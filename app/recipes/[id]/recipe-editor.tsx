"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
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
import { DeletedNotice } from "../../../lib/outbox/deleted-notice";
import { isDeleted, type DocStatus } from "../../../lib/outbox/types";
import { TABLE, validateRecipeBody, withFermentationSteps, withMashSteps, withMisc, withWater, type LineKind, type RecipeBody } from "../../../lib/recipe/body";
import { conflictFromRevision, validConflict, type ConflictVersion, type Names } from "../../../lib/recipe/compare";
import { computeNumbers } from "../../../lib/recipe/calc";
import { canRedo, canUndo, clear, createHistory, jump, record, redo, stepLabel, undo, type History, type Move } from "../../../lib/recipe/history";
import { deleteRecipe, listBatchIds } from "../../../lib/recipe/delete";
import { substitute } from "../../../lib/recipe/substitute";
import { addLine, lineKindOf, moveLine, newLine, removeLine, updateLine, type Source } from "../../../lib/recipe/edit";
import type { StyleOption } from "../../../lib/recipe/style-fit";
import { loadConflictRevision, loadRecipe, type EquipmentOption, type LoadedRecipe } from "../../../lib/recipe/repository";
import type { WaterProfileOption } from "../../../lib/recipe/water";
import type { OwnIngredient } from "../../../lib/library/repository";
import type { UiVersion } from "../../../lib/ui-version";
import { focusRecipesHeadingNext } from "../recipes-heading";
import { ConflictNotice, RestoredNotice, type ConflictDeps, type RestoreState } from "./conflict-notice";
import { DELETE_BUTTON_ID, DeleteDialog, DeleteRecipeButton } from "./delete-dialog";
import { OPENING, createDeleteFlow, type DeleteFlow, type DeleteState } from "./delete-flow";
import { createEditGate } from "./edit-gate";
import { EditHistory, HISTORY_HEADING_ID, HISTORY_REDO_ID, HISTORY_UNDO_ID, historyStepId } from "./edit-history";
import { openRecipe } from "./open-recipe";
import { LOCK_NOTICE_ID, LockNotice, ReadOnlyFrame } from "./lock-notice";
import { TEXT, statusView, type StatusView } from "./messages";
import { createFermentationActions } from "./fermentation-section";
import { useFocusRequest } from "./focus-request";
import { lineToggleId, moreButtonId } from "./line-disclosure";
import { createMashActions } from "./mash-section";
import { createMiscActions } from "./misc-section";
import { ReauthDialog } from "./reauth-dialog";
import { REAUTH_CLOSED, reauthReducer } from "./reauth-state";
import { BATCH_INPUT_ID } from "./batch-scale";
import { RecipeView, addButtonId, firstFieldId, type Actions, type EditMode } from "./recipe-view";
import type { Substituting } from "./substitute-panel";
import { substituteButtonId } from "./substitute-panel";
import { packFitButtonId } from "./pack-fit-panel";
import { fitTargetButtonId } from "./fit-target-panel";
import { BatchSection } from "./batch-section";
import { EDIT_BUTTON_ID, RecipeReading } from "./recipe-reading";
import { SaveStatus } from "./save-status";
import { useBrewRun, type BrewResult } from "./use-brew";
import { beerGround } from "../../beer-ground";
import { createStyle } from "../../../lib/library/repository";
import { TYPICAL_PREFIX, typicalStyle } from "../../../lib/library/typical-styles";
import styles from "./recipe-editor.module.css";

type Props = {
  ui?: UiVersion;
  userId: string;
  recipeId: string;
  server: { version: number; body: RecipeBody } | null;
  styleOptions: StyleOption[];
  equipment: EquipmentOption[];
  waterProfiles: WaterProfileOption[];
  ingredients: OwnIngredient[];
  batches: BatchSummary[] | null;
  conflict: ConflictVersion | null;
};

const ASKING_SLOW_MS = 4000;

type Phase = "opening" | "ready" | "missing" | "invalid";

export function RecipeEditor({ ui = "1", userId, recipeId, server, styleOptions: ownStyles, equipment, waterProfiles, ingredients, batches, conflict: pageConflict }: Props) {
  const [phase, setPhase] = useState<Phase>("opening");
  const [body, setBody] = useState<RecipeBody | null>(null);
  const [view, setView] = useState<StatusView>({ text: TEXT.saved, signIn: false });
  const [localStoreFailed, setLocalStoreFailed] = useState(false);
  const [adding, setAdding] = useState<LineKind | null>(null);
  const [substituting, setSubstituting] = useState<Substituting | null>(null);
  const [fitting, setFitting] = useState<string | null>(null);
  const [openLine, setOpenLine] = useState<string | null>(null);
  const [targeting, setTargeting] = useState(false);
  const [lockState, setLockState] = useState<LockState>("acquiring");
  const [asked, setAsked] = useState(0);
  const [slow, setSlow] = useState(false);
  const [refused, setRefused] = useState(false);
  const [rawConflict, setRawConflict] = useState<{ body: unknown; version: number } | null>(null);
  const [revisionConflict, setRevisionConflict] = useState<ConflictVersion | null>(null);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [previous, setPrevious] = useState<RecipeBody | null>(null);
  const [fieldsKey, setFieldsKey] = useState(0);
  const [restoreState, setRestoreState] = useState<RestoreState>("idle");
  const [reauth, dispatchReauth] = useReducer(reauthReducer, REAUTH_CLOSED);
  const [deleted, setDeleted] = useState(false);
  const [deletion, setDeletion] = useState<DeleteState | null>(null);
  const [history, setHistoryState] = useState<History>(clear);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [reopened, setReopened] = useState(0);
  const router = useRouter();
  const [addedStyles, setAddedStyles] = useState<StyleOption[]>([]);
  const [styleFailed, setStyleFailed] = useState(false);
  const styleOptions = useMemo(
    () => [...addedStyles, ...ownStyles.filter((own) => !addedStyles.some((added) => added.id === own.id))],
    [addedStyles, ownStyles],
  );
  const deleteFlow = useRef<DeleteFlow | null>(null);
  const outboxRef = useRef<Outbox | null>(null);
  const lockRef = useRef<DocLock | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusRef = useFocusRequest(headingRef);
  const historyRef = useRef(history);
  const applying = useRef(false);
  const committing = useRef(0);
  const dismissedVersion = useRef<number | null>(null);
  const initial = useRef({ server, equipment, conflict: pageConflict });
  const [gate] = useState(createEditGate);
  const writable = isWritable(lockState);

  const setHistory = useCallback((next: History) => {
    historyRef.current = next;
    setHistoryState(next);
  }, []);

  const closePanels = useCallback(() => {
    dispatchReauth({ type: "lost" });
    setAdding(null);
    setSubstituting(null);
    setFitting(null);
    setOpenLine(null);
    setTargeting(false);
    setConflictOpen(false);
    setPrevious(null);
    deleteFlow.current?.lost();
  }, []);

  const onStatus = useCallback(
    (next: DocStatus) => {
      if (isDeleted(next)) {
        gate.lock();
        setHistory(clear());
        setDeleted(true);
        return;
      }
      setLocalStoreFailed(next.localStoreFailed);
      setRawConflict(outboxRef.current?.conflict(TABLE, recipeId) ?? null);
      const unsent = committing.current > 0 || gate.hasPending();
      dispatchReauth({ type: "status", status: next.status, writable: gate.writable() });
      setView(unsent && next.status === "synced" ? statusView({ ...next, status: "pending" }) : statusView(next));
    },
    [gate, recipeId, setHistory],
  );

  useEffect(() => {
    gate.bind({
      commit: async (next) => {
        if (!applying.current) setHistory(record(historyRef.current, next));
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
      release: async () => (await outboxRef.current?.release(TABLE, recipeId)) ?? true,
    });
  }, [gate, onStatus, recipeId, setHistory]);

  useEffect(() => {
    const lock = createDocLock(TABLE, recipeId, { onYield: () => gate.yieldEdits() });
    lockRef.current = lock;
    let previous: LockState = "acquiring";
    const unsubscribe = lock.subscribe((next) => {
      if (next === "blocked") {
        gate.lock();
        setHistory(clear());
        closePanels();
        if (previous === "held") focusRef.current = LOCK_NOTICE_ID;
      } else if (next === "held") {
        setAsked(0);
        setSlow(false);
        setRefused(false);
        if (!gate.kept()) setPhase("opening");
      }
      previous = next;
      setLockState(next);
    });
    const stopWaiting = lock.onOtherHeld(() => {
      setAsked(0);
      setSlow(false);
      setRefused(false);
    });
    const stopRefused = lock.onRefused(() => setRefused(true));
    return () => {
      unsubscribe();
      stopWaiting();
      stopRefused();
      lock.release();
      lockRef.current = null;
    };
  }, [recipeId, gate, setHistory, closePanels, focusRef]);

  useEffect(() => {
    if (asked === 0) return;
    const timer = setTimeout(() => setSlow(true), ASKING_SLOW_MS);
    return () => clearTimeout(timer);
  }, [asked]);

  useEffect(() => {
    if (!writable) return;
    const outbox = getOutbox(userId);
    if (!outbox) return;
    outboxRef.current = outbox;
    const unsubscribe = outbox.subscribe(TABLE, recipeId, onStatus);
    const unbind = bindPageLifecycle(
      () => void gate.flush(),
      () => outbox.endSession(TABLE, recipeId),
    );
    let cancelled = false;
    let releasing = false;
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted || releasing) return;
      closePanels();
      setPhase("opening");
      if (!gate.writable()) {
        cancelled = true;
        setReopened((count) => count + 1);
        return;
      }
      releasing = true;
      void (async () => {
        const released = await gate.yieldEdits();
        gate.kept();
        releasing = false;
        if (cancelled) {
          if (!lockRef.current || !isWritable(lockRef.current.state())) gate.lock();
        } else if (released) setReopened((count) => count + 1);
        else {
          setPhase("ready");
          focusRef.current = "recipe-heading";
        }
      })();
    };
    window.addEventListener("pageshow", onPageShow);
    const showRevision = async (loaded: LoadedRecipe) => {
      setRevisionConflict(null);
      if (loaded.status !== "found") return;
      const supabase = createClient();
      const { server: page, conflict: shown } = initial.current;
      const next =
        loaded.version === page?.version
          ? shown
          : supabase && conflictFromRevision(loaded.version, await loadConflictRevision(supabase, recipeId));
      if (!cancelled && next?.version !== dismissedVersion.current) setRevisionConflict(next);
    };
    void (async () => {
      const kept = gate.writable() ? gate.body() : null;
      if (kept) {
        setPhase("ready");
        setHistory(createHistory(kept));
        onStatus(outbox.status(TABLE, recipeId));
        focusRef.current = "recipe-heading";
        return;
      }
      let loaded: LoadedRecipe = { status: "failed" };
      const load = async () => {
        const supabase = createClient();
        if (supabase) loaded = await loadRecipe(supabase, recipeId);
        return loaded;
      };
      const result = await openRecipe(outbox, recipeId, load, () => cancelled);
      if (result.status === "cancelled") return;
      if (result.status === "missing") {
        setPhase("missing");
      } else if (result.status !== "ready" || !validateRecipeBody(result.body)) {
        setPhase("invalid");
      } else {
        const opened = withFermentationSteps(withMisc(withMashSteps(withWater(result.body))));
        gate.open(opened);
        setHistory(createHistory(opened));
        setBody(opened);
        onStatus(outbox.status(TABLE, recipeId));
        setPhase("ready");
        requestPersistentStorage();
        focusRef.current = "recipe-heading";
        const profiles = initial.current.equipment;
        if (opened.equipmentProfileId === null && profiles.length > 0) {
          const next = { ...opened, equipmentProfileId: profiles[0].id };
          gate.open(next);
          setHistory(createHistory(next));
          setBody(next);
          void outbox.commit(TABLE, recipeId, next);
        }
        await showRevision(loaded);
      }
    })();
    return () => {
      cancelled = true;
      unsubscribe();
      unbind();
      window.removeEventListener("pageshow", onPageShow);
      void gate.flush();
      setHistory(clear());
    };
  }, [writable, reopened, userId, recipeId, onStatus, gate, setHistory, closePanels, focusRef]);

  const flushEdits = useCallback(() => gate.flush(), [gate]);
  const dismissReauth = useCallback(() => dispatchReauth({ type: "dismiss" }), []);
  const reauthFallback = useCallback(() => document.getElementById(LOCK_NOTICE_ID) ?? headingRef.current, []);

  const edit = useCallback(
    (update: (current: RecipeBody) => RecipeBody, mode: EditMode): boolean => {
      const before = gate.body();
      const next = gate.edit(update, mode);
      if (!next) return false;
      setBody(next);
      setPrevious(null);
      const unchanged = JSON.stringify(next) === JSON.stringify(before);
      setView((current) => (current.signIn && unchanged ? current : { text: TEXT.saving, signIn: false }));
      return true;
    },
    [gate],
  );

  const conflict = useMemo(
    () => (rawConflict ? validConflict(rawConflict) : revisionConflict),
    [rawConflict, revisionConflict],
  );

  const conflictDeps: ConflictDeps = useMemo(
    () => ({
        edit: (update, mode) => {
          let before: RecipeBody | null = null;
          const applied = edit((current) => {
            before = current;
            return update(current);
          }, mode);
          if (applied) {
            setPrevious(before);
            setFieldsKey((key) => key + 1);
          }
          return applied;
        },
        other: conflict?.body ?? null,
        open: conflictOpen,
        restoreState,
        setRestoreState,
        keep: async () => {
          await gate.flush();
          return (await getOutbox(userId)?.keep(TABLE, recipeId)) ?? false;
        },
        setOpen: setConflictOpen,
        focus: (id) => {
          focusRef.current = id;
        },
        settle: () => {
          getOutbox(userId)?.dismissConflict(TABLE, recipeId);
          setRawConflict(null);
          setRevisionConflict(null);
          dismissedVersion.current = conflict?.version ?? null;
          setConflictOpen(false);
          setRestoreState("idle");
          focusRef.current = "recipe-heading";
        },
      }),
    [conflict, conflictOpen, restoreState, gate, edit, userId, recipeId, focusRef],
  );

  const putBack = () => {
    if (!previous || !edit(() => previous, "now")) return;
    setFieldsKey((key) => key + 1);
    focusRef.current = "recipe-heading";
  };

  const applyMove = (pick: (current: History) => Move | null, focusAfter: (next: History) => string) => {
    void gate.flush();
    const move = pick(historyRef.current);
    if (!move) return;
    let applied = false;
    applying.current = true;
    try {
      applied = edit(() => move.target, "now");
    } finally {
      applying.current = false;
    }
    if (!applied) return;
    setHistory(move.history);
    setAdding(null);
    setSubstituting(null);
    setFitting(null);
    setTargeting(false);
    setFieldsKey((key) => key + 1);
    focusRef.current = focusAfter(move.history);
  };

  const onUndo = () => applyMove(undo, (next) => (canUndo(next) ? HISTORY_UNDO_ID : HISTORY_HEADING_ID));
  const onRedo = () => applyMove(redo, (next) => (canRedo(next) ? HISTORY_REDO_ID : HISTORY_HEADING_ID));
  const onJump = (id: number) =>
    applyMove((current) => jump(current, id), (next) => (next.steps.some((item) => item.id === id) ? historyStepId(id) : HISTORY_HEADING_ID));

  const moveFocus = useCallback((id: string) => {
    focusRef.current = id;
  }, [focusRef]);

  const showLine = useCallback(
    (id: string | null) => {
      void gate.flush();
      setSubstituting(null);
      setFitting(null);
      setOpenLine(id);
    },
    [gate],
  );

  const toggleLine = (id: string, fieldId: string) => {
    const closing = openLine === id;
    showLine(closing ? null : id);
    focusRef.current = closing ? lineToggleId(id) : fieldId;
  };

  const actions: Actions = useMemo(
    () => ({
      edit,
      mash: {
        add: () => createMashActions(edit, moveFocus, () => crypto.randomUUID()).add(),
        remove: (id) => createMashActions(edit, moveFocus, () => crypto.randomUUID()).remove(id),
        move: (id, offset, button) => createMashActions(edit, moveFocus, () => crypto.randomUUID()).move(id, offset, button),
      },
      fermentation: {
        add: () => createFermentationActions(edit, moveFocus, () => crypto.randomUUID()).add(),
        remove: (id) => createFermentationActions(edit, moveFocus, () => crypto.randomUUID()).remove(id),
        move: (id, offset, button) =>
          createFermentationActions(edit, moveFocus, () => crypto.randomUUID()).move(id, offset, button),
      },
      misc: {
        add: () => {
          const id = crypto.randomUUID();
          createMiscActions(edit, moveFocus, () => id).add();
          if (ui === "2") showLine(id);
        },
        remove: (id) => createMiscActions(edit, moveFocus, () => crypto.randomUUID()).remove(id),
      },
      openAdd: (kind) => {
        setSubstituting(null);
        setFitting(null);
        setTargeting(false);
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
        if (ui === "2") showLine(line.id);
        focusRef.current = firstFieldId(kind, line.id);
      },
      openSubstitute: (kind, id) => {
        setAdding(null);
        setFitting(null);
        setTargeting(false);
        setSubstituting({ kind, id });
      },
      closeSubstitute: (id) => {
        setSubstituting(null);
        focusRef.current = ui === "2" ? moreButtonId(id) : substituteButtonId(id);
      },
      substitute: (kind, id, source, amount) => {
        const newId = crypto.randomUUID();
        const profile = initial.current.equipment.find((item) => item.id === gate.body()?.equipmentProfileId);
        const applied = edit(
          (latest) => substitute(latest, profile?.body ?? null, kind, id, source, amount, newId) ?? latest,
          "now",
        );
        setSubstituting(null);
        const shownId = applied ? newId : id;
        if (ui === "2") showLine(shownId);
        focusRef.current = ui === "2" ? moreButtonId(shownId) : substituteButtonId(shownId);
      },
      openPackFit: (id) => {
        setAdding(null);
        setSubstituting(null);
        setTargeting(false);
        setFitting(id);
      },
      closePackFit: (id) => {
        setFitting(null);
        focusRef.current = ui === "2" ? moreButtonId(id) : packFitButtonId(id);
      },
      fitPack: (id, massG) => {
        if (edit((latest) => updateLine(latest, "hops", id, { massG }), "now")) setFieldsKey((key) => key + 1);
        setFitting(null);
        focusRef.current = ui === "2" ? moreButtonId(id) : packFitButtonId(id);
      },
      openFitTarget: () => {
        setAdding(null);
        setSubstituting(null);
        setFitting(null);
        setTargeting(true);
      },
      closeFitTarget: () => {
        setTargeting(false);
        focusRef.current = fitTargetButtonId;
      },
      scaled: () => {
        setFieldsKey((key) => key + 1);
        focusRef.current = BATCH_INPUT_ID;
      },
      applyFitTarget: (update) => {
        if (edit(update, "now")) setFieldsKey((key) => key + 1);
        setTargeting(false);
        focusRef.current = fitTargetButtonId;
      },
      remove: (kind, id) => {
        setSubstituting(null);
        setFitting(null);
        setTargeting(false);
        if (edit((latest) => removeLine(latest, kind, id), "now")) focusRef.current = addButtonId(kind);
      },
      move: (kind, id, offset, button) => {
        if (edit((latest) => moveLine(latest, kind, id, offset), "now")) focusRef.current = `${id}-${button}`;
      },
    }),
    [edit, moveFocus, gate, focusRef, ui, showLine],
  );

  const chooseStyle = async (value: string) => {
    setStyleFailed(false);
    if (!value.startsWith(TYPICAL_PREFIX)) {
      actions.edit((latest) => ({ ...latest, styleId: value || null }), "now");
      return;
    }
    const typical = typicalStyle(value.slice(TYPICAL_PREFIX.length));
    const supabase = createClient();
    const result = typical && supabase ? await createStyle(supabase, typical) : null;
    if (result?.status !== "created") return setStyleFailed(true);
    const { id, name, body: ranges } = result.item;
    setAddedStyles((added) => [{ id, name, body: ranges }, ...added]);
    actions.edit((latest) => ({ ...latest, styleId: id }), "now");
  };

  const brew = async (): Promise<BrewResult> => {
    const outbox = outboxRef.current;
    if (!outbox || !gate.body() || !gate.writable()) return { ok: false, reason: "failed" };
    let recipe: RecipeBody;
    let save: DocStatus;
    do {
      await gate.flush();
      recipe = gate.body()!;
      await outbox.send(TABLE, recipeId);
      save = outbox.status(TABLE, recipeId);
    } while (gate.writable() && (save.status === "synced" || save.status === "pending") && (gate.body() !== recipe || gate.hasPending()));
    if (!lockRef.current) return { ok: false, reason: "failed" };
    if (!gate.writable() || save.status !== "synced") return { ok: false, reason: "unsaved", save };
    const batch = buildBatchBody({ recipeId, recipe, equipment, waterProfiles });
    if (!batch) return { ok: false, reason: "failed" };
    const id = crypto.randomUUID();
    await outbox.create(BATCH_TABLE, id, BATCH_SCHEMA_VERSION, batch);
    return { ok: true, id };
  };
  const brewRun = useBrewRun(brew);

  const openDelete = () => {
    const flow = createDeleteFlow(
      {
        listBatches: async () => {
          const supabase = createClient();
          return supabase ? listBatchIds(supabase, recipeId) : null;
        },
        prepare: async () => {
          await gate.flush();
          await outboxRef.current?.send(TABLE, recipeId);
        },
        remove: async () => {
          const supabase = createClient();
          return supabase ? deleteRecipe(supabase, recipeId) : false;
        },
        discard: async (batchIds) => {
          const outbox = getOutbox(userId);
          if (!outbox) return;
          await outbox.discard(TABLE, recipeId);
          await Promise.all(batchIds.map((id) => outbox.discard(BATCH_TABLE, id)));
        },
        leave: () => {
          focusRecipesHeadingNext();
          router.replace("/recipes");
        },
        close: () => {
          setDeletion(null);
          focusRef.current = DELETE_BUTTON_ID;
        },
      },
      setDeletion,
    );
    deleteFlow.current = flow;
    setDeletion(OPENING);
    void flow.count();
  };

  const takeOver = () => {
    setAsked((count) => count + 1);
    setSlow(false);
    setRefused(false);
    lockRef.current?.requestHandover();
  };

  const startEditing = () => {
    brewRun.clear();
    setEditing(true);
    focusRef.current = "recipe-heading";
  };

  const doneEditing = () => {
    brewRun.clear();
    void gate.flush();
    setAdding(null);
    setSubstituting(null);
    setFitting(null);
    setTargeting(false);
    setOpenLine(null);
    setEditing(false);
    focusRef.current = EDIT_BUTTON_ID;
  };

  const progress = asked === 0 ? "idle" : refused ? "refused" : slow ? "slow" : "asking";

  const readOnlyBody = useMemo(
    () => (server && validateRecipeBody(server.body) ? withFermentationSteps(withMisc(withMashSteps(withWater(server.body)))) : null),
    [server],
  );

  if (deleted) return <DeletedNotice text={TEXT.notFound} className={styles.notice} />;
  if (!getSupabaseEnv()) return <p className={styles.notice}>{TEXT.notConnected}</p>;
  const interim = readOnlyBody !== null && (lockState === "acquiring" || (writable && phase === "opening"));
  if (lockState === "acquiring" && !interim) return <p className={styles.notice}>{TEXT.opening}</p>;
  if (writable && phase === "missing") return <p className={styles.notice}>{TEXT.notFound}</p>;
  if (writable && phase === "invalid") return <p role="alert" className={styles.notice}>{TEXT.loadFailed}</p>;
  const live = writable && !interim;
  const shown = live ? body : (body ?? readOnlyBody);
  if (!shown) {
    if (writable) return <p className={styles.notice}>{TEXT.opening}</p>;
    if (server === null) return <LockNotice progress={progress} hasRecipe={false} onTakeOver={takeOver} />;
    return <p role="alert" className={styles.notice}>{TEXT.loadFailed}</p>;
  }
  if (live && phase === "opening") return <p className={styles.notice}>{TEXT.opening}</p>;

  const names: Names = {
    style: (id) => styleOptions.find((style) => style.id === id)?.name ?? "No style",
    equipment: (id) => (id === null ? "None" : (equipment.find((profile) => profile.id === id)?.name ?? id)),
    waterProfile: (id) => (id === null ? "None" : (waterProfiles.find((profile) => profile.id === id)?.name ?? id)),
  };
  const entries = [...history.steps].reverse().map((item) => ({ id: item.id, label: stepLabel(item, names) }));
  const equipmentBody = equipment.find((profile) => profile.id === shown.equipmentProfileId)?.body ?? null;
  const numbers = computeNumbers(shown, equipmentBody);

  const saveStatus = (
    <SaveStatus
      view={view}
      localStoreFailed={localStoreFailed}
      onSignIn={(opener) => dispatchReauth({ type: "request", opener })}
    />
  );
  const notices = (
    <>
      {!live && !interim && (
        <LockNotice progress={progress} hasRecipe onTakeOver={takeOver} />
      )}
      {live && conflict && (
        <ConflictNotice yours={shown} other={conflict.body} names={names} deps={conflictDeps} />
      )}
      {live && previous && <RestoredNotice onPutBack={putBack} onDismiss={() => {
          setPrevious(null);
          focusRef.current = "recipe-heading";
        }} />}
    </>
  );
  const reauthDialog = live && reauth.open && (
    <ReauthDialog
      ownerId={userId}
      opener={reauth.opener}
      fallback={reauthFallback}
      flush={flushEdits}
      onDismiss={dismissReauth}
    />
  );

  if (ui === "2" && !editing) {
    return (
      <>
        <RecipeReading
          body={shown}
          numbers={numbers}
          styleOptions={styleOptions}
          equipment={equipment}
          waterProfiles={waterProfiles}
          readOnly={!live}
          headingRef={headingRef}
          notices={
            <>
              {live && (view.text !== TEXT.saved || localStoreFailed) && saveStatus}
              {notices}
            </>
          }
          run={brewRun}
          onEdit={startEditing}
        />
        {reauthDialog}
      </>
    );
  }

  const editor = (
    <>
      {ui === "2" && (
        <div>
          <button type="button" className={styles.secondary} onClick={doneEditing}>
            {TEXT.doneEditing}
          </button>
        </div>
      )}
      <header className={styles.header}>
        <h1 ref={headingRef} tabIndex={-1} className={styles.title}>
          {shown.name}
        </h1>
        {live && saveStatus}
      </header>
      <EditHistory
        entries={entries}
        writable={live}
        canUndo={canUndo(history)}
        canRedo={canRedo(history)}
        open={historyOpen}
        onToggle={setHistoryOpen}
        onUndo={onUndo}
        onRedo={onRedo}
        onJump={onJump}
      />
      {notices}
      {styleFailed && (
        <p role="alert" className={styles.notice}>
          {TEXT.styleFailed}
        </p>
      )}
      <ReadOnlyFrame writable={live}>
        <RecipeView
          key={`${fieldsKey}-${live}`}
          body={shown}
          styleOptions={styleOptions}
          equipment={equipment}
          waterProfiles={waterProfiles}
          ingredients={ingredients}
          numbers={numbers}
          adding={adding}
          substituting={substituting}
          fitting={fitting}
          targeting={targeting}
          actions={{ ...actions, chooseStyle: (value) => void chooseStyle(value) }}
          lines={ui === "2" ? { openId: openLine, toggle: toggleLine } : undefined}
        />
      </ReadOnlyFrame>
      <BatchSection canBrew={numbers !== null} readOnly={!live} batches={batches} run={brewRun} />
      <DeleteRecipeButton readOnly={!live} onOpen={openDelete} />
      {deletion && (
        <DeleteDialog
          name={shown.name}
          state={deletion}
          onCancel={() => deleteFlow.current?.dismiss()}
          onConfirm={() => void deleteFlow.current?.confirm()}
          onRecount={() => void deleteFlow.current?.count()}
        />
      )}
      {reauthDialog}
    </>
  );

  return ui === "2" ? <div className={styles.ground} style={beerGround(numbers?.ebc ?? null).style}>{editor}</div> : editor;
}
