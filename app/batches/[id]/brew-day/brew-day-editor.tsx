"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef } from "react";
import type { BatchBody } from "../../../../lib/batch/body";
import { LOCK_TEXT, LockNotice, ReadOnlyFrame } from "../../../../lib/batch/lock-notice";
import { useBatchDocument } from "../../../../lib/batch/use-batch-document";
import { DeletedNotice } from "../../../../lib/outbox/deleted-notice";
import { getSupabaseEnv } from "../../../../lib/supabase/env";
import type { UiVersion } from "../../../../lib/ui-version";
import { Checklist } from "./checklist";
import { TEXT, statusView, type StatusView } from "./messages";
import { StepByStep } from "./step-by-step";
import { useWakeLock } from "./use-wake-lock";
import styles from "./brew-day.module.css";

type Props = {
  ui: UiVersion;
  userId: string;
  batchId: string;
  server: { version: number; body: BatchBody; recipeId: string | null } | null;
};

const SAVING: StatusView = { text: TEXT.saving, signIn: false };
const SAVED: StatusView = { text: TEXT.saved, signIn: false };

export function BrewDayEditor({ ui, userId, batchId, server }: Props) {
  const focusHeading = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const onOpened = useCallback(async () => {
    focusHeading.current = true;
  }, []);

  const { lockState, phase, deleted, body, view, localStoreFailed, writable, edit, takeOver, progress } = useBatchDocument<StatusView>({
    userId,
    batchId,
    server,
    statusView,
    savingView: SAVING,
    initialView: SAVED,
    onOpened,
  });

  useWakeLock(phase === "ready" && writable && !deleted);

  useEffect(() => {
    if (!focusHeading.current) return;
    focusHeading.current = false;
    headingRef.current?.focus();
  });

  const toggle = useCallback(
    (stepId: string, checked: boolean) => {
      edit((current) => {
        const rest = (current.ticked ?? []).filter((id) => id !== stepId);
        return { ...current, ticked: checked ? [...rest, stepId] : rest };
      }, "now");
    },
    [edit],
  );

  const setGrainTemperature = useCallback(
    (grainTemperatureC: number) => {
      edit((current) => ({ ...current, grainTemperatureC }), "now");
    },
    [edit],
  );

  const changeBody = useCallback(
    (change: (current: BatchBody) => BatchBody) => {
      edit(change, "now");
    },
    [edit],
  );

  if (deleted) {
    return (
      <>
        <DeletedNotice text={TEXT.notFound} className={styles.notice} />
        <Link className={styles.link} href="/recipes">
          {TEXT.backToBatches}
        </Link>
      </>
    );
  }
  if (!getSupabaseEnv()) return <p className={styles.notice}>{TEXT.notConnected}</p>;
  if (lockState === "acquiring") return <p className={styles.notice}>{TEXT.opening}</p>;
  if (writable && (phase === "missing" || phase === "invalid")) {
    return (
      <>
        <p className={styles.notice}>{phase === "missing" ? TEXT.notFound : TEXT.loadFailed}</p>
        <Link className={styles.link} href="/recipes">
          {TEXT.backToBatches}
        </Link>
      </>
    );
  }
  if (!body) {
    if (writable) return <p className={styles.notice}>{TEXT.opening}</p>;
    if (server === null) return <LockNotice progress={progress} hasBatch={false} onTakeOver={takeOver} />;
    return <p role="alert" className={styles.notice}>{TEXT.loadFailed}</p>;
  }
  if (writable && phase === "opening") return <p className={styles.notice}>{TEXT.opening}</p>;

  if (ui === "2") {
    return (
      <StepByStep
        body={body}
        batchId={batchId}
        writable={writable}
        view={view}
        localStoreFailed={localStoreFailed}
        lockNotice={writable ? null : <LockNotice progress={progress} hasBatch onTakeOver={takeOver} />}
        headingRef={headingRef}
        onToggle={toggle}
        onGrainTemperature={setGrainTemperature}
        onChangeBody={changeBody}
      />
    );
  }

  return (
    <>
      <header className={styles.header}>
        <h1 ref={headingRef} tabIndex={-1} className={styles.title} id="brew-day-heading">
          {TEXT.title}: {body.recipe_snapshot.recipe.name}
        </h1>
        {writable && (
          <div role="status" className={styles.status} data-testid="save-status">
            {view.text}
            {view.signIn && (
              <>
                {" "}
                <Link href="/sign-in">{TEXT.signIn}</Link>
              </>
            )}
          </div>
        )}
      </header>
      {!writable && <LockNotice progress={progress} hasBatch onTakeOver={takeOver} />}
      {writable && localStoreFailed && (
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
      {!writable && <p className={styles.help}>{LOCK_TEXT.readOnlyCue}</p>}
      <ReadOnlyFrame writable={writable}>
        <Checklist body={body} batchId={batchId} onToggle={toggle} onGrainTemperature={setGrainTemperature} onChangeBody={changeBody} />
      </ReadOnlyFrame>
    </>
  );
}
