"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SCHEMA_VERSION, TABLE, validateBatchBody, type BatchBody } from "../../../lib/batch/body";
import { TABLE as READING_TABLE, manualReadingRow, toReading, type Reading } from "../../../lib/batch/reading";
import { getOutbox } from "../../../lib/outbox/browser";
import { bindPageLifecycle, createCommitQueue } from "../../../lib/outbox/commit";
import type { Outbox } from "../../../lib/outbox/outbox";
import type { DocStatus } from "../../../lib/outbox/types";
import { getSupabaseEnv } from "../../../lib/supabase/env";
import { SaveStatus } from "../../recipes/[id]/save-status";
import { TEXT as RECIPE_TEXT, type StatusView } from "../../recipes/[id]/messages";
import { BatchView, type Actions, type ReadingEntry } from "./batch-view";
import { TEXT, statusView } from "./messages";
import styles from "./batch.module.css";

const SAVING_AFTER_MS = 1000;
const SYNCED: DocStatus = { status: "synced", reason: null, localStoreFailed: false };

type Props = {
  userId: string;
  batchId: string;
  server: { version: number; body: BatchBody; recipeId: string | null } | null;
  readings: Reading[];
};

type Phase = "opening" | "ready" | "missing" | "invalid";

export function BatchEditor({ userId, batchId, server, readings: serverReadings }: Props) {
  const [phase, setPhase] = useState<Phase>("opening");
  const [body, setBody] = useState<BatchBody | null>(null);
  const [view, setView] = useState<StatusView>({ text: "Saved", signIn: false });
  const [localStoreFailed, setLocalStoreFailed] = useState(false);
  const [readings, setReadings] = useState<ReadingEntry[]>(() => serverReadings.map((reading) => ({ reading, status: SYNCED })));
  const bodyRef = useRef<BatchBody | null>(null);
  const outboxRef = useRef<Outbox | null>(null);
  const queueRef = useRef<ReturnType<typeof createCommitQueue<BatchBody>> | null>(null);
  const focusRef = useRef<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const savingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initial = useRef(server);

  const onStatus = useCallback((next: DocStatus) => {
    if (savingTimer.current) clearTimeout(savingTimer.current);
    savingTimer.current = null;
    setLocalStoreFailed(next.localStoreFailed);
    if (next.status === "pending" || next.status === "no-local-store") {
      savingTimer.current = setTimeout(() => setView({ text: TEXT.saving, signIn: false }), SAVING_AFTER_MS);
    } else {
      setView(statusView(next));
    }
  }, []);

  useEffect(() => {
    const outbox = getOutbox(userId);
    if (!outbox) return;
    outboxRef.current = outbox;
    const queue = createCommitQueue<BatchBody>((next) => outbox.commit(TABLE, batchId, next));
    queueRef.current = queue;
    const unsubscribe = outbox.subscribe(TABLE, batchId, onStatus);
    const unsubscribeRows = outbox.subscribeRows(READING_TABLE, (id, status) => {
      setReadings((current) => current.map((entry) => (entry.reading.id === id ? { ...entry, status } : entry)));
    });
    const unbind = bindPageLifecycle(() => void queue.flush());
    let cancelled = false;
    void outbox.open(TABLE, batchId, SCHEMA_VERSION, initial.current).then(async (opened) => {
      if (cancelled) return;
      if (!opened) {
        setPhase("missing");
      } else if (!validateBatchBody(opened.body)) {
        setPhase("invalid");
      } else {
        bodyRef.current = opened.body;
        setBody(opened.body);
        onStatus(outbox.status(TABLE, batchId));
        const pending = await outbox.openRows(READING_TABLE);
        if (cancelled) return;
        setReadings((current) => {
          const known = new Set(current.map((entry) => entry.reading.id));
          const added = pending.flatMap((entry) => {
            const reading = entry.row.batch_id === batchId && !known.has(entry.id) ? toReading(entry.row, entry.id) : null;
            return reading ? [{ reading, status: entry.status }] : [];
          });
          return [...current, ...added];
        });
        focusRef.current = "initial";
        setPhase("ready");
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
      unsubscribeRows();
      unbind();
      void queue.flush();
      if (savingTimer.current) clearTimeout(savingTimer.current);
    };
  }, [userId, batchId, onStatus]);

  useEffect(() => {
    const requested = focusRef.current;
    if (!requested) return;
    const id =
      requested === "initial" ? (window.location.hash === "#readings-title" ? "readings-title" : "batch-heading") : requested;
    const target = id === "batch-heading" ? headingRef.current : document.getElementById(id);
    if (!target) return;
    focusRef.current = null;
    target.focus();
    requestAnimationFrame(() => {
      if (document.activeElement !== target && target.isConnected) target.focus();
    });
  });

  const edit = useCallback((update: (current: BatchBody) => BatchBody, mode: "stage" | "now") => {
    if (!bodyRef.current || !queueRef.current) return;
    const next = update(bodyRef.current);
    bodyRef.current = next;
    setBody(next);
    if (mode === "stage") queueRef.current.stage(next);
    else void queueRef.current.commit(next);
  }, []);

  const actions: Actions = useMemo(
    () => ({
      setBrewDate: (value) => edit((current) => ({ ...current, brewDate: value }), "now"),
      stageNotes: (text) => edit((current) => ({ ...current, notes: text }), "stage"),
      flushNotes: () => void queueRef.current?.flush(),
      addReading: async (role, gravitySg, measuredAt) => {
        const outbox = outboxRef.current;
        if (!outbox) return false;
        const id = crypto.randomUUID();
        const row = manualReadingRow({ batchId, role, gravitySg, measuredAt });
        const reading = toReading(row, id);
        if (!reading) return false;
        setReadings((current) => [...current, { reading, status: { ...SYNCED, status: "pending" } }]);
        try {
          await outbox.insertRow(READING_TABLE, id, row, { table: TABLE, id: batchId });
        } catch {
          setReadings((current) => current.filter((entry) => entry.reading.id !== id));
          return false;
        }
        setTimeout(() => document.getElementById(`reading-${id}`)?.focus(), 0);
        return true;
      },
      dismiss: (id) => {
        void outboxRef.current?.discardRow(READING_TABLE, id);
        setReadings((current) => current.filter((entry) => entry.reading.id !== id));
        focusRef.current = "readings-title";
      },
    }),
    [edit, batchId],
  );

  if (!getSupabaseEnv()) return <p className={styles.notice}>{TEXT.notConnected}</p>;
  if (phase === "missing") return <p className={styles.notice}>{TEXT.notFound}</p>;
  if (phase === "invalid") return <p role="alert" className={styles.notice}>{TEXT.loadFailed}</p>;
  if (phase === "opening" || !body) return <p className={styles.notice}>{TEXT.opening}</p>;

  const recipeId = server ? server.recipeId : body.recipeId;
  const rowStates = readings.map((entry) => entry.status.status);
  const rejectedReading = rowStates.includes("rejected");
  const shown: StatusView = rejectedReading
    ? { text: TEXT.readingRejected, signIn: false }
    : view.text === RECIPE_TEXT.saved && rowStates.includes("auth-required")
      ? { text: RECIPE_TEXT.authRequired, signIn: true }
      : view.text === RECIPE_TEXT.saved && rowStates.includes("local-only")
        ? { text: RECIPE_TEXT.localOnly, signIn: false }
        : view;

  return (
    <>
      <header className={styles.header}>
        <h1 ref={headingRef} tabIndex={-1} className={styles.title} id="batch-heading">
          {body.recipe_snapshot.recipe.name}
        </h1>
        <SaveStatus view={shown} localStoreFailed={localStoreFailed} />
      </header>
      <BatchView body={body} batchId={batchId} recipeId={recipeId} readings={readings} actions={actions} />
    </>
  );
}
