"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TABLE, type BatchBody } from "../../../lib/batch/body";
import { TABLE as READING_TABLE, manualReadingRow, toReading, type Reading } from "../../../lib/batch/reading";
import { getOutbox } from "../../../lib/outbox/browser";
import { DeletedNotice } from "../../../lib/outbox/deleted-notice";
import type { Outbox } from "../../../lib/outbox/outbox";
import type { DocStatus } from "../../../lib/outbox/types";
import { LockNotice, ReadOnlyFrame } from "../../../lib/batch/lock-notice";
import { useBatchDocument } from "../../../lib/batch/use-batch-document";
import { createClient } from "../../../lib/supabase/browser";
import { getSupabaseEnv } from "../../../lib/supabase/env";
import { putOnTap, takeOffTap, type TapSlot } from "../../../lib/tap/repository";
import { SaveStatus } from "../../recipes/[id]/save-status";
import { TEXT as RECIPE_TEXT, type StatusView } from "../../recipes/[id]/messages";
import { BatchView, type Actions, type ReadingEntry } from "./batch-view";
import { BatchViewV2 } from "./batch-view-v2";
import { TEXT, statusView } from "./messages";
import { statusActions } from "./status-actions";
import styles from "./batch.module.css";
import v2Styles from "./batch-v2.module.css";

const SYNCED: DocStatus = { status: "synced", reason: null, localStoreFailed: false };

type Props = {
  userId: string;
  batchId: string;
  server: { version: number; body: BatchBody; recipeId: string | null } | null;
  readings: Reading[];
  tapSlot: TapSlot | null;
  v2?: boolean;
};

const SAVING: StatusView = { text: TEXT.saving, signIn: false };
const SAVED: StatusView = { text: "Saved", signIn: false };

export function BatchEditor({ userId, batchId, server, readings: serverReadings, tapSlot, v2 }: Props) {
  const [readings, setReadings] = useState<ReadingEntry[]>(() => serverReadings.map((reading) => ({ reading, status: SYNCED })));
  const [announcement, setAnnouncement] = useState("");
  const focusRef = useRef<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const onOpened = useCallback(
    async (outbox: Outbox, cancelled: () => boolean) => {
      const pending = await outbox.openRows(READING_TABLE);
      if (cancelled()) return;
      setReadings((current) => {
        const known = new Set(current.map((entry) => entry.reading.id));
        const added = pending.flatMap((entry) => {
          const reading = entry.row.batch_id === batchId && !known.has(entry.id) ? toReading(entry.row, entry.id) : null;
          return reading ? [{ reading, status: entry.status }] : [];
        });
        return [...current, ...added];
      });
      focusRef.current = "initial";
    },
    [batchId],
  );

  const doc = useBatchDocument<StatusView>({ userId, batchId, server, statusView, savingView: SAVING, initialView: SAVED, onOpened });
  const { lockState, phase, deleted, body, view, localStoreFailed, writable, edit, flush, isWritable, takeOver, progress } = doc;

  useEffect(() => {
    if (!writable) return;
    const outbox = getOutbox(userId);
    if (!outbox) return;
    return outbox.subscribeRows(READING_TABLE, (id, status) => {
      setReadings((current) => current.map((entry) => (entry.reading.id === id ? { ...entry, status } : entry)));
    });
  }, [writable, userId]);

  useEffect(() => {
    const requested = focusRef.current;
    if (!requested) return;
    const id =
      requested === "initial" ? (window.location.hash === "#readings-title" ? "readings-title" : "batch-heading") : requested;
    const target = id === "batch-heading" ? headingRef.current : document.getElementById(id);
    if (!target) return;
    focusRef.current = null;
    const row = target.closest("details");
    if (row) row.open = true;
    target.focus();
    requestAnimationFrame(() => {
      if (document.activeElement !== target && target.isConnected) target.focus();
    });
  });

  const requestFocus = useCallback((id: string) => {
    focusRef.current = id;
  }, []);

  const actions: Actions = useMemo(() => {
    const change = () => statusActions(edit, requestFocus, setAnnouncement);
    return {
      setStatus: (status) => change().setStatus(status),
      finish: () => change().finish(),
      reopen: () => change().reopen(),
      archive: () => change().archive(),
      restore: () => change().restore(),
      tap: {
        put: async (slot) => {
          const client = createClient();
          return client !== null && (await putOnTap(client, batchId, slot)).ok;
        },
        takeOff: async (slot) => {
          const client = createClient();
          return client !== null && (await takeOffTap(client, slot)).ok;
        },
      },
      setBrewDate: (value) => edit((current) => ({ ...current, brewDate: value }), "now"),
      stageNotes: (text) => edit((current) => ({ ...current, notes: text }), "stage"),
      flushNotes: () => flush(),
      addReading: async (role, gravitySg, measuredAt) => {
        const outbox = getOutbox(userId);
        if (!outbox || !isWritable()) return false;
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
        if (!isWritable()) return;
        void getOutbox(userId)?.discardRow(READING_TABLE, id);
        setReadings((current) => current.filter((entry) => entry.reading.id !== id));
        focusRef.current = "readings-title";
      },
    };
  }, [edit, flush, isWritable, requestFocus, batchId, userId]);

  if (deleted) return <DeletedNotice text={TEXT.notFound} className={styles.notice} />;
  if (!getSupabaseEnv()) return <p className={styles.notice}>{TEXT.notConnected}</p>;
  if (lockState === "acquiring") return <p className={styles.notice}>{TEXT.opening}</p>;
  if (writable && phase === "missing") return <p className={styles.notice}>{TEXT.notFound}</p>;
  if (writable && phase === "invalid") return <p role="alert" className={styles.notice}>{TEXT.loadFailed}</p>;
  if (!body) {
    if (writable) return <p className={styles.notice}>{TEXT.opening}</p>;
    if (server === null) return <LockNotice progress={progress} hasBatch={false} onTakeOver={takeOver} />;
    return <p role="alert" className={styles.notice}>{TEXT.loadFailed}</p>;
  }
  if (writable && phase === "opening") return <p className={styles.notice}>{TEXT.opening}</p>;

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
  const View = v2 ? BatchViewV2 : BatchView;
  const { name } = body.recipe_snapshot.recipe;

  return (
    <>
      <header className={v2 ? v2Styles.header : styles.header}>
        <h1
          ref={headingRef}
          tabIndex={-1}
          className={v2 ? `${styles.title} ${name.length > 30 ? v2Styles.longName : v2Styles.name}` : styles.title}
          id="batch-heading"
        >
          {name}
        </h1>
        {writable && <SaveStatus view={shown} localStoreFailed={localStoreFailed} />}
      </header>
      {writable && (
        <p role="status" className={styles.srOnly}>
          {announcement}
        </p>
      )}
      {!writable && <LockNotice progress={progress} hasBatch onTakeOver={takeOver} />}
      <ReadOnlyFrame writable={writable}>
        <View body={body} batchId={batchId} recipeId={recipeId} tapSlot={tapSlot} readings={readings} actions={actions} />
      </ReadOnlyFrame>
    </>
  );
}
