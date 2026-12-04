"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SCHEMA_VERSION as BATCH_SCHEMA_VERSION, TABLE as BATCH_TABLE } from "../../../lib/batch/body";
import type { BatchSummary } from "../../../lib/batch/repository";
import { buildBatchBody } from "../../../lib/batch/snapshot";
import { getOutbox } from "../../../lib/outbox/browser";
import { getSupabaseEnv } from "../../../lib/supabase/env";
import { bindPageLifecycle, createCommitQueue } from "../../../lib/outbox/commit";
import { requestPersistentStorage } from "../../../lib/outbox/persist";
import type { Outbox } from "../../../lib/outbox/outbox";
import type { DocStatus } from "../../../lib/outbox/types";
import { SCHEMA_VERSION, TABLE, validateRecipeBody, withMashSteps, withMisc, withWater, type LineKind, type RecipeBody } from "../../../lib/recipe/body";
import { computeNumbers } from "../../../lib/recipe/calc";
import { substitute } from "../../../lib/recipe/substitute";
import { addLine, lineKindOf, moveLine, newLine, removeLine, type Source } from "../../../lib/recipe/edit";
import type { StyleOption } from "../../../lib/recipe/style-fit";
import type { EquipmentOption } from "../../../lib/recipe/repository";
import type { WaterProfileOption } from "../../../lib/recipe/water";
import type { OwnIngredient } from "../../../lib/library/repository";
import { TEXT, statusView, type StatusView } from "./messages";
import { createMashActions } from "./mash-section";
import { createMiscActions } from "./misc-section";
import { RecipeView, addButtonId, firstFieldId, type Actions, type EditMode } from "./recipe-view";
import type { Substituting } from "./substitute-panel";
import { substituteButtonId } from "./substitute-panel";
import { BatchSection, type BrewResult } from "./batch-section";
import { SaveStatus } from "./save-status";
import styles from "./recipe-editor.module.css";

type Props = {
  userId: string;
  recipeId: string;
  server: { version: number; body: RecipeBody } | null;
  styleOptions: StyleOption[];
  equipment: EquipmentOption[];
  waterProfiles: WaterProfileOption[];
  ingredients: OwnIngredient[];
  batches: BatchSummary[] | null;
};

type Phase = "opening" | "ready" | "missing" | "invalid";

export function RecipeEditor({ userId, recipeId, server, styleOptions, equipment, waterProfiles, ingredients, batches }: Props) {
  const [phase, setPhase] = useState<Phase>("opening");
  const [body, setBody] = useState<RecipeBody | null>(null);
  const [view, setView] = useState<StatusView>({ text: TEXT.saved, signIn: false });
  const [localStoreFailed, setLocalStoreFailed] = useState(false);
  const [adding, setAdding] = useState<LineKind | null>(null);
  const [substituting, setSubstituting] = useState<Substituting | null>(null);
  const bodyRef = useRef<RecipeBody | null>(null);
  const outboxRef = useRef<Outbox | null>(null);
  const queueRef = useRef<ReturnType<typeof createCommitQueue<RecipeBody>> | null>(null);
  const focusRef = useRef<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const committing = useRef(0);
  const initial = useRef({ server, equipment });

  const onStatus = useCallback((next: DocStatus) => {
    setLocalStoreFailed(next.localStoreFailed);
    const unsent = committing.current > 0 || queueRef.current?.hasPending() === true;
    setView(unsent && next.status === "synced" ? statusView({ ...next, status: "pending" }) : statusView(next));
  }, []);

  useEffect(() => {
    const outbox = getOutbox(userId);
    if (!outbox) return;
    outboxRef.current = outbox;
    const queue = createCommitQueue<RecipeBody>(async (next) => {
      committing.current += 1;
      try {
        await outbox.commit(TABLE, recipeId, next);
      } finally {
        committing.current -= 1;
        onStatus(outbox.status(TABLE, recipeId));
      }
    });
    queueRef.current = queue;
    const unsubscribe = outbox.subscribe(TABLE, recipeId, onStatus);
    const unbind = bindPageLifecycle(() => void queue.flush());
    let cancelled = false;
    void outbox.open(TABLE, recipeId, SCHEMA_VERSION, initial.current.server).then((opened) => {
      if (cancelled) return;
      if (!opened) {
        setPhase("missing");
      } else if (!validateRecipeBody(opened.body)) {
        setPhase("invalid");
      } else {
        const loaded = withMisc(withMashSteps(withWater(opened.body)));
        bodyRef.current = loaded;
        setBody(loaded);
        onStatus(outbox.status(TABLE, recipeId));
        setPhase("ready");
        requestPersistentStorage();
        focusRef.current = "recipe-heading";
        const profiles = initial.current.equipment;
        if (loaded.equipmentProfileId === null && profiles.length > 0) {
          const next = { ...loaded, equipmentProfileId: profiles[0].id };
          bodyRef.current = next;
          setBody(next);
          void outbox.commit(TABLE, recipeId, next);
        }
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
      unbind();
      void queue.flush();
    };
  }, [userId, recipeId, onStatus]);

  useEffect(() => {
    const id = focusRef.current;
    if (!id) return;
    focusRef.current = null;
    const target = id === "recipe-heading" ? headingRef.current : document.getElementById(id);
    target?.focus();
  });

  const edit = useCallback((update: (current: RecipeBody) => RecipeBody, mode: EditMode): boolean => {
    if (!bodyRef.current || !queueRef.current) return false;
    const next = update(bodyRef.current);
    if (next === bodyRef.current) return false;
    bodyRef.current = next;
    setBody(next);
    setView({ text: TEXT.saving, signIn: false });
    if (mode === "stage") queueRef.current.stage(next);
    else void queueRef.current.commit(next);
    return true;
  }, []);

  const moveFocus = useCallback((id: string) => {
    focusRef.current = id;
  }, []);

  const actions: Actions = useMemo(
    () => ({
      edit,
      mash: {
        add: () => createMashActions(edit, moveFocus, () => crypto.randomUUID()).add(),
        remove: (id) => createMashActions(edit, moveFocus, () => crypto.randomUUID()).remove(id),
        move: (id, offset, button) => createMashActions(edit, moveFocus, () => crypto.randomUUID()).move(id, offset, button),
      },
      misc: {
        add: () => createMiscActions(edit, moveFocus, () => crypto.randomUUID()).add(),
        remove: (id) => createMiscActions(edit, moveFocus, () => crypto.randomUUID()).remove(id),
      },
      openAdd: (kind) => {
        setSubstituting(null);
        setAdding(kind);
      },
      closeAdd: (kind) => {
        setAdding(null);
        focusRef.current = addButtonId(kind);
      },
      pick: (kind: LineKind, source: Source) => {
        const current = bodyRef.current;
        if (!current || lineKindOf(source) !== kind) return;
        const line = newLine(source, crypto.randomUUID(), current.boilTimeMin);
        if (!edit((latest) => addLine(latest, kind, line), "now")) return;
        setAdding(null);
        focusRef.current = firstFieldId(kind, line.id);
      },
      openSubstitute: (kind, id) => {
        setAdding(null);
        setSubstituting({ kind, id });
      },
      closeSubstitute: (id) => {
        setSubstituting(null);
        focusRef.current = substituteButtonId(id);
      },
      substitute: (kind, id, source, amount) => {
        const newId = crypto.randomUUID();
        const profile = initial.current.equipment.find((item) => item.id === bodyRef.current?.equipmentProfileId);
        const applied = edit(
          (latest) => substitute(latest, profile?.body ?? null, kind, id, source, amount, newId) ?? latest,
          "now",
        );
        setSubstituting(null);
        focusRef.current = substituteButtonId(applied ? newId : id);
      },
      remove: (kind, id) => {
        setSubstituting(null);
        if (edit((latest) => removeLine(latest, kind, id), "now")) focusRef.current = addButtonId(kind);
      },
      move: (kind, id, offset, button) => {
        if (edit((latest) => moveLine(latest, kind, id, offset), "now")) focusRef.current = `${id}-${button}`;
      },
    }),
    [edit, moveFocus],
  );

  const brew = async (): Promise<BrewResult> => {
    const outbox = outboxRef.current;
    if (!outbox || !bodyRef.current) return { ok: false, reason: "failed" };
    await queueRef.current?.flush();
    if (outbox.status(TABLE, recipeId).status !== "synced" || queueRef.current?.hasPending()) return { ok: false, reason: "unsaved" };
    const batch = buildBatchBody({ recipeId, recipe: bodyRef.current, equipment, waterProfiles });
    if (!batch) return { ok: false, reason: "failed" };
    const id = crypto.randomUUID();
    await outbox.create(BATCH_TABLE, id, BATCH_SCHEMA_VERSION, batch);
    return { ok: true, id };
  };

  if (!getSupabaseEnv()) return <p className={styles.notice}>{TEXT.notConnected}</p>;
  if (phase === "missing") return <p className={styles.notice}>{TEXT.notFound}</p>;
  if (phase === "invalid") return <p role="alert" className={styles.notice}>{TEXT.loadFailed}</p>;
  if (phase === "opening" || !body) return <p className={styles.notice}>{TEXT.opening}</p>;

  const equipmentBody = equipment.find((profile) => profile.id === body.equipmentProfileId)?.body ?? null;
  const numbers = computeNumbers(body, equipmentBody);

  return (
    <>
      <header className={styles.header}>
        <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
          {body.name}
        </h1>
        <SaveStatus view={view} localStoreFailed={localStoreFailed} />
      </header>
      <RecipeView
        body={body}
        styleOptions={styleOptions}
        equipment={equipment}
        waterProfiles={waterProfiles}
        ingredients={ingredients}
        numbers={numbers}
        adding={adding}
        substituting={substituting}
        actions={actions}
      />
      <BatchSection canBrew={numbers !== null} batches={batches} brew={brew} />
    </>
  );
}
