"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SCHEMA_VERSION, TABLE, validateBatchBody, type BatchBody } from "../../../../lib/batch/body";
import { getOutbox } from "../../../../lib/outbox/browser";
import { bindPageLifecycle, createCommitQueue } from "../../../../lib/outbox/commit";
import type { DocStatus } from "../../../../lib/outbox/types";
import { statusViewWhileUnsent } from "../../../../lib/batch/save-status";
import { getSupabaseEnv } from "../../../../lib/supabase/env";
import { Checklist } from "./checklist";
import { TEXT, statusView, type StatusView } from "./messages";
import { useWakeLock } from "./use-wake-lock";
import styles from "./brew-day.module.css";


type Props = {
  userId: string;
  batchId: string;
  server: { version: number; body: BatchBody; recipeId: string | null } | null;
};

type Phase = "opening" | "ready" | "missing" | "invalid";

export function BrewDayEditor({ userId, batchId, server }: Props) {
  const [phase, setPhase] = useState<Phase>("opening");
  const [body, setBody] = useState<BatchBody | null>(null);
  const [view, setView] = useState<StatusView>({ text: TEXT.saved, signIn: false });
  const [localStoreFailed, setLocalStoreFailed] = useState(false);
  const bodyRef = useRef<BatchBody | null>(null);
  const queueRef = useRef<ReturnType<typeof createCommitQueue<BatchBody>> | null>(null);
  const focusHeading = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const committing = useRef(0);
  const initial = useRef(server);

  useWakeLock(phase === "ready");

  const onStatus = useCallback((next: DocStatus) => {
    setLocalStoreFailed(next.localStoreFailed);
    const unsent = committing.current > 0 || queueRef.current?.hasPending() === true;
    setView(statusViewWhileUnsent(next, unsent, statusView));
  }, []);

  useEffect(() => {
    const outbox = getOutbox(userId);
    if (!outbox) return;
    const queue = createCommitQueue<BatchBody>(async (next) => {
      committing.current += 1;
      try {
        await outbox.commit(TABLE, batchId, next);
      } finally {
        committing.current -= 1;
        onStatus(outbox.status(TABLE, batchId));
      }
    });
    queueRef.current = queue;
    const unsubscribe = outbox.subscribe(TABLE, batchId, onStatus);
    const unbind = bindPageLifecycle(() => void queue.flush());
    let cancelled = false;
    void outbox.open(TABLE, batchId, SCHEMA_VERSION, initial.current).then((opened) => {
      if (cancelled) return;
      if (!opened) {
        setPhase("missing");
      } else if (!validateBatchBody(opened.body)) {
        setPhase("invalid");
      } else {
        bodyRef.current = opened.body;
        setBody(opened.body);
        onStatus(outbox.status(TABLE, batchId));
        focusHeading.current = true;
        setPhase("ready");
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
      unbind();
      void queue.flush();
    };
  }, [userId, batchId, onStatus]);

  useEffect(() => {
    if (!focusHeading.current) return;
    focusHeading.current = false;
    headingRef.current?.focus();
  });

  const toggle = useCallback((stepId: string, checked: boolean) => {
    const current = bodyRef.current;
    if (!current || !queueRef.current) return;
    const rest = (current.ticked ?? []).filter((id) => id !== stepId);
    const next = { ...current, ticked: checked ? [...rest, stepId] : rest };
    bodyRef.current = next;
    setBody(next);
    setView({ text: TEXT.saving, signIn: false });
    void queueRef.current.commit(next);
  }, []);

  if (!getSupabaseEnv()) return <p className={styles.notice}>{TEXT.notConnected}</p>;
  if (phase === "missing" || phase === "invalid") {
    return (
      <>
        <p className={styles.notice}>{phase === "missing" ? TEXT.notFound : TEXT.loadFailed}</p>
        <Link className={styles.link} href="/recipes">
          {TEXT.backToBatches}
        </Link>
      </>
    );
  }
  if (phase === "opening" || !body) return <p className={styles.notice}>{TEXT.opening}</p>;

  return (
    <>
      <header className={styles.header}>
        <h1 ref={headingRef} tabIndex={-1} className={styles.title} id="brew-day-heading">
          {TEXT.title}: {body.recipe_snapshot.recipe.name}
        </h1>
        <div role="status" className={styles.status} data-testid="save-status">
          {view.text}
          {view.signIn && (
            <>
              {" "}
              <Link href="/sign-in">{TEXT.signIn}</Link>
            </>
          )}
        </div>
      </header>
      {localStoreFailed && (
        <p role="alert" className={styles.notice}>
          {TEXT.noLocalStore}
        </p>
      )}
      <p className={styles.meta}>
        <Link className={styles.link} href={`/batches/${batchId}`}>
          {TEXT.backToBatch}
        </Link>
        <Link className={styles.link} href={`/batches/${batchId}/shopping-list`}>
          {TEXT.shoppingList}
        </Link>
      </p>
      <Checklist body={body} batchId={batchId} onToggle={toggle} />
    </>
  );
}
