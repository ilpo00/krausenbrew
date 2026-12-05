"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getOutbox } from "../outbox/browser";
import { bindPageLifecycle } from "../outbox/commit";
import { createEditGate } from "../outbox/edit-gate";
import type { Outbox } from "../outbox/outbox";
import { isDeleted, type DocStatus } from "../outbox/types";
import { useDocLock } from "../outbox/use-doc-lock";
import { createClient } from "../supabase/browser";
import { SCHEMA_VERSION, TABLE, validateBatchBody, type BatchBody } from "./body";
import { LOCK_NOTICE_ID } from "./lock-notice";
import { openBatch } from "./open-batch";
import { loadBatch } from "./repository";
import { statusViewWhileUnsent } from "./save-status";

export type ServerBatch = { version: number; body: BatchBody; recipeId: string | null } | null;
export type BatchPhase = "opening" | "ready" | "missing" | "invalid";

type Options<View> = {
  userId: string;
  batchId: string;
  server: ServerBatch;
  statusView: (status: DocStatus) => View;
  savingView: View;
  initialView: View;
  onOpened?: (outbox: Outbox, cancelled: () => boolean) => Promise<void>;
};

export function useBatchDocument<View>({ userId, batchId, server, statusView, savingView, initialView, onOpened }: Options<View>) {
  const [phase, setPhase] = useState<BatchPhase>("opening");
  const [body, setBody] = useState<BatchBody | null>(null);
  const [view, setView] = useState<View>(initialView);
  const [localStoreFailed, setLocalStoreFailed] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const outboxRef = useRef<Outbox | null>(null);
  const committing = useRef(0);
  const needsFresh = useRef(false);
  const focusNotice = useRef(false);
  const [initial] = useState(server);
  const latest = useRef({ statusView, onOpened });
  useEffect(() => {
    latest.current = { statusView, onOpened };
  });
  const [gate] = useState(() => createEditGate<BatchBody>());

  const onStatus = useCallback(
    (next: DocStatus) => {
      if (isDeleted(next)) {
        gate.lock();
        setDeleted(true);
        return;
      }
      setLocalStoreFailed(next.localStoreFailed);
      const unsent = committing.current > 0 || gate.hasPending();
      setView(statusViewWhileUnsent(next, unsent, latest.current.statusView));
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
          await outbox.commit(TABLE, batchId, next);
        } finally {
          committing.current -= 1;
          onStatus(outbox.status(TABLE, batchId));
        }
      },
      release: async () => (await outboxRef.current?.release(TABLE, batchId)) ?? true,
    });
  }, [gate, onStatus, batchId]);

  const lock = useDocLock(TABLE, batchId, {
    onYield: () => gate.yieldEdits(),
    onBlocked: () => {
      gate.lock();
      needsFresh.current = true;
      focusNotice.current = true;
    },
    onHeld: () => {
      if (gate.kept()) needsFresh.current = false;
      else setPhase("opening");
    },
  });
  const { writable } = lock;

  useEffect(() => {
    if (!writable) return;
    const outbox = getOutbox(userId);
    if (!outbox) return;
    outboxRef.current = outbox;
    const unsubscribe = outbox.subscribe(TABLE, batchId, onStatus);
    const unbind = bindPageLifecycle(() => void gate.flush());
    let cancelled = false;
    void (async () => {
      const outcome = await openBatch<NonNullable<ServerBatch>, { body: unknown }>((source) => outbox.open(TABLE, batchId, SCHEMA_VERSION, source), {
        initial,
        startFresh: needsFresh.current,
        cancelled: () => cancelled,
        load: async () => {
          const supabase = createClient();
          const loaded = supabase ? await loadBatch(supabase, batchId) : { status: "failed" as const };
          return loaded.status === "found"
            ? { status: "found", row: { version: loaded.version, body: loaded.body, recipeId: loaded.recipeId } }
            : { status: loaded.status };
        },
      });
      if (outcome.status === "cancelled") return;
      if (outcome.status !== "opened") {
        setPhase(outcome.status === "failed" ? "invalid" : "missing");
      } else if (!validateBatchBody(outcome.doc.body)) {
        setPhase("invalid");
      } else {
        needsFresh.current = false;
        gate.open(outcome.doc.body);
        setBody(outcome.doc.body);
        onStatus(outbox.status(TABLE, batchId));
        await latest.current.onOpened?.(outbox, () => cancelled);
        if (cancelled) return;
        setPhase("ready");
      }
    })();
    return () => {
      cancelled = true;
      unsubscribe();
      unbind();
      void gate.flush();
    };
  }, [writable, userId, batchId, onStatus, gate, initial]);

  useEffect(() => {
    if (!focusNotice.current) return;
    const notice = document.getElementById(LOCK_NOTICE_ID);
    if (!notice) return;
    focusNotice.current = false;
    notice.focus();
  });

  const edit = useCallback(
    (update: (current: BatchBody) => BatchBody, mode: "stage" | "now") => {
      const next = gate.edit(update, mode);
      if (!next) return;
      setBody(next);
      setView(savingView);
    },
    [gate, savingView],
  );

  const flush = useCallback(() => void gate.flush(), [gate]);
  const isWritable = useCallback(() => gate.writable(), [gate]);

  const readOnlyBody = useMemo(() => (initial && validateBatchBody(initial.body) ? initial.body : null), [initial]);

  return {
    ...lock,
    phase,
    deleted,
    body: writable ? body : (body ?? readOnlyBody),
    view,
    localStoreFailed,
    edit,
    flush,
    isWritable,
  };
}
