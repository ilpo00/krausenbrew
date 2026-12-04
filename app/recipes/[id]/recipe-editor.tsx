"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SCHEMA_VERSION as BATCH_SCHEMA_VERSION, TABLE as BATCH_TABLE } from "../../../lib/batch/body";
import type { BatchSummary } from "../../../lib/batch/repository";
import { buildBatchBody } from "../../../lib/batch/snapshot";
import { getOutbox } from "../../../lib/outbox/browser";
import { createClient } from "../../../lib/supabase/browser";
import { getSupabaseEnv } from "../../../lib/supabase/env";
import { bindPageLifecycle } from "../../../lib/outbox/commit";
import { createDocLock, isWritable, type DocLock, type LockState } from "../../../lib/outbox/doc-lock";
import { requestPersistentStorage } from "../../../lib/outbox/persist";
import type { Outbox } from "../../../lib/outbox/outbox";
import type { DocStatus } from "../../../lib/outbox/types";
import { SCHEMA_VERSION, TABLE, validateRecipeBody, withMashSteps, withMisc, withWater, type LineKind, type RecipeBody } from "../../../lib/recipe/body";
import { computeNumbers } from "../../../lib/recipe/calc";
import { substitute } from "../../../lib/recipe/substitute";
import { addLine, lineKindOf, moveLine, newLine, removeLine, type Source } from "../../../lib/recipe/edit";
import type { StyleOption } from "../../../lib/recipe/style-fit";
import { loadRecipe, type EquipmentOption } from "../../../lib/recipe/repository";
import type { WaterProfileOption } from "../../../lib/recipe/water";
import type { OwnIngredient } from "../../../lib/library/repository";
import { createEditGate } from "./edit-gate";
import { LOCK_NOTICE_ID, LockNotice, ReadOnlyFrame } from "./lock-notice";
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
  const [lockState, setLockState] = useState<LockState>("acquiring");
  const [asking, setAsking] = useState(false);
  const outboxRef = useRef<Outbox | null>(null);
  const lockRef = useRef<DocLock | null>(null);
  const focusRef = useRef<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const committing = useRef(0);
  const needsFresh = useRef(false);
  const initial = useRef({ server, equipment });
  const [gate] = useState(createEditGate);
  const writable = isWritable(lockState);

  const onStatus = useCallback(
    (next: DocStatus) => {
      setLocalStoreFailed(next.localStoreFailed);
      const unsent = committing.current > 0 || gate.hasPending();
      setView(unsent && next.status === "synced" ? statusView({ ...next, status: "pending" }) : statusView(next));
    },
    [gate],
  );

  useEffect(() => {
    gate.bind({
      commit: async (next) => {
        const outbox = outboxRef.current;
        if (!outbox) return;
        committing.current += 1;
        try {
          await outbox.commit(TABLE, recipeId, next);
        } finally {
          committing.current -= 1;
          onStatus(outbox.status(TABLE, recipeId));
        }
      },
      release: async () => {
        await outboxRef.current?.release(TABLE, recipeId);
      },
    });
  }, [gate, onStatus, recipeId]);

  useEffect(() => {
    const lock = createDocLock(TABLE, recipeId, { onYield: () => gate.yieldEdits() });
    lockRef.current = lock;
    let previous: LockState = "acquiring";
    const unsubscribe = lock.subscribe((next) => {
      if (next === "blocked") {
        gate.lock();
        needsFresh.current = true;
        setAdding(null);
        setSubstituting(null);
        if (previous === "held") focusRef.current = LOCK_NOTICE_ID;
      } else if (next === "held") {
        setAsking(false);
        setPhase("opening");
      }
      previous = next;
      setLockState(next);
    });
    return () => {
      unsubscribe();
      lock.release();
      lockRef.current = null;
    };
  }, [recipeId, gate]);

  useEffect(() => {
    if (!writable) return;
    const outbox = getOutbox(userId);
    if (!outbox) return;
    outboxRef.current = outbox;
    const unsubscribe = outbox.subscribe(TABLE, recipeId, onStatus);
    const unbind = bindPageLifecycle(() => void gate.flush());
    let cancelled = false;
    void (async () => {
      let source = initial.current.server;
      let loadFailed = false;
      if (needsFresh.current) {
        const supabase = createClient();
        const loaded = supabase ? await loadRecipe(supabase, recipeId) : { status: "failed" as const };
        if (cancelled) return;
        source = loaded.status === "found" ? { version: loaded.version, body: loaded.body } : null;
        loadFailed = loaded.status === "failed";
      }
      const opened = await outbox.open(TABLE, recipeId, SCHEMA_VERSION, source);
      if (cancelled) return;
      if (!opened) {
        setPhase(loadFailed ? "invalid" : "missing");
      } else if (!validateRecipeBody(opened.body)) {
        setPhase("invalid");
      } else {
        needsFresh.current = false;
        const loaded = withMisc(withMashSteps(withWater(opened.body)));
        gate.open(loaded);
        setBody(loaded);
        onStatus(outbox.status(TABLE, recipeId));
        setPhase("ready");
        requestPersistentStorage();
        focusRef.current = "recipe-heading";
        const profiles = initial.current.equipment;
        if (loaded.equipmentProfileId === null && profiles.length > 0) {
          const next = { ...loaded, equipmentProfileId: profiles[0].id };
          gate.open(next);
          setBody(next);
          void outbox.commit(TABLE, recipeId, next);
        }
      }
    })();
    return () => {
      cancelled = true;
      unsubscribe();
      unbind();
      void gate.flush();
    };
  }, [writable, userId, recipeId, onStatus, gate]);

  useEffect(() => {
    const id = focusRef.current;
    if (!id) return;
    focusRef.current = null;
    const target = id === "recipe-heading" ? headingRef.current : document.getElementById(id);
    target?.focus();
  });

  const edit = useCallback(
    (update: (current: RecipeBody) => RecipeBody, mode: EditMode): boolean => {
      const next = gate.edit(update, mode);
      if (!next) return false;
      setBody(next);
      setView({ text: TEXT.saving, signIn: false });
      return true;
    },
    [gate],
  );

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
        const current = gate.body();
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
        const profile = initial.current.equipment.find((item) => item.id === gate.body()?.equipmentProfileId);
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
    [edit, moveFocus, gate],
  );

  const brew = async (): Promise<BrewResult> => {
    const outbox = outboxRef.current;
    if (!outbox || !gate.body() || !gate.writable()) return { ok: false, reason: "failed" };
    await gate.flush();
    const recipe = gate.body();
    if (!recipe || outbox.status(TABLE, recipeId).status !== "synced" || gate.hasPending()) return { ok: false, reason: "unsaved" };
    const batch = buildBatchBody({ recipeId, recipe, equipment, waterProfiles });
    if (!batch) return { ok: false, reason: "failed" };
    const id = crypto.randomUUID();
    await outbox.create(BATCH_TABLE, id, BATCH_SCHEMA_VERSION, batch);
    return { ok: true, id };
  };

  const takeOver = () => {
    setAsking(true);
    lockRef.current?.requestHandover();
  };

  const readOnlyBody = useMemo(
    () => (server && validateRecipeBody(server.body) ? withMisc(withMashSteps(withWater(server.body))) : null),
    [server],
  );

  if (!getSupabaseEnv()) return <p className={styles.notice}>{TEXT.notConnected}</p>;
  if (lockState === "acquiring") return <p className={styles.notice}>{TEXT.opening}</p>;
  if (writable && phase === "missing") return <p className={styles.notice}>{TEXT.notFound}</p>;
  if (writable && phase === "invalid") return <p role="alert" className={styles.notice}>{TEXT.loadFailed}</p>;
  const shown = writable ? body : (body ?? readOnlyBody);
  if (!shown) {
    if (writable) return <p className={styles.notice}>{TEXT.opening}</p>;
    if (server === null) return <LockNotice asking={asking} onTakeOver={takeOver} />;
    return <p role="alert" className={styles.notice}>{TEXT.loadFailed}</p>;
  }
  if (writable && phase === "opening") return <p className={styles.notice}>{TEXT.opening}</p>;

  const equipmentBody = equipment.find((profile) => profile.id === shown.equipmentProfileId)?.body ?? null;
  const numbers = computeNumbers(shown, equipmentBody);

  return (
    <>
      <header className={styles.header}>
        <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
          {shown.name}
        </h1>
        {writable && <SaveStatus view={view} localStoreFailed={localStoreFailed} />}
      </header>
      {!writable && (
        <LockNotice asking={asking} onTakeOver={takeOver} />
      )}
      <ReadOnlyFrame writable={writable}>
        <RecipeView
          body={shown}
          styleOptions={styleOptions}
          equipment={equipment}
          waterProfiles={waterProfiles}
          ingredients={ingredients}
          numbers={numbers}
          adding={adding}
          substituting={substituting}
          actions={actions}
        />
      </ReadOnlyFrame>
      <BatchSection canBrew={numbers !== null} readOnly={!writable} batches={batches} brew={brew} />
    </>
  );
}
