"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { abv } from "@krausenbrew/brew-calc";
import { STATUS_LABELS } from "../../../lib/batch/body";
import { browserRestoreDeps, createRestoreController, type RestoreDeps } from "../../../lib/batch/archived-restore";
import type { ArchivedBatch } from "../../../lib/batch/repository";
import { NBSP } from "../../../lib/recipe/fields";
import { format } from "../../../lib/recipe/style-fit";
import { TEXT as BATCH_TEXT } from "../[id]/messages";
import styles from "./archived.module.css";

export const TEXT = {
  title: "Archived batches",
  empty: "No archived batches.",
  loadFailed: "Couldn't load your archived batches. Reload the page to try again.",
  noBrewDate: "No brew date",
  notMeasured: "Not measured",
  log: "Batch log",
  restore: "Restore",
  restoring: "Restoring…",
  blocked: "This batch is open in another tab. Restore it there.",
  failed: "Couldn't restore this batch. Give it another go.",
  back: "Back to finished batches",
} as const;

const formatBrewDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

const sg = (value: number | null) => (value === null ? TEXT.notMeasured : `${value.toFixed(3)}${NBSP}SG`);
const measuredAbv = (og: number | null, fg: number | null) =>
  og !== null && fg !== null && fg <= og ? `${format("abv", abv(og, fg))}${NBSP}%` : TEXT.notMeasured;

type Props = { batches: ArchivedBatch[] | null; userId: string; deps?: RestoreDeps };

export function ArchivedList({ batches, userId, deps }: Props) {
  const controller = useMemo(
    () => createRestoreController(deps ?? browserRestoreDeps(userId, BATCH_TEXT.restored)),
    [deps, userId],
  );
  const view = useSyncExternalStore(controller.subscribe, controller.getView, controller.getView);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!view.focusHeading) return;
    heading.current?.focus();
    controller.clearFocus();
  }, [view.focusHeading, controller]);

  const rows = (batches ?? []).filter((batch) => !view.restored.has(batch.id));

  return (
    <>
      <h1 ref={heading} tabIndex={-1} className={`${styles.title} ${styles.heading}`}>
        {TEXT.title}
      </h1>
      <p role="status" className={styles.srOnly}>
        {view.announcement}
      </p>
      {batches === null ? (
        <p role="alert" className={styles.notice}>
          {TEXT.loadFailed}
        </p>
      ) : rows.length === 0 ? (
        <p className={styles.notice}>{TEXT.empty}</p>
      ) : (
        <ul className={styles.list}>
          {rows.map((batch) => (
            <li key={batch.id} className={styles.item}>
              <h2 className={styles.name}>{batch.body.recipe_snapshot.recipe.name}</h2>
              <dl className={styles.strip}>
                <div>
                  <dt>Brew date</dt>
                  <dd>
                    {batch.brewDate ? (
                      <time dateTime={batch.brewDate}>{formatBrewDate.format(new Date(`${batch.brewDate}T00:00:00Z`))}</time>
                    ) : (
                      TEXT.noBrewDate
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{STATUS_LABELS[batch.body.status]}</dd>
                </div>
                <div>
                  <dt>Measured OG</dt>
                  <dd>{sg(batch.og)}</dd>
                </div>
                <div>
                  <dt>Measured FG</dt>
                  <dd>{sg(batch.fg)}</dd>
                </div>
                <div>
                  <dt>Measured ABV</dt>
                  <dd>{measuredAbv(batch.og, batch.fg)}</dd>
                </div>
              </dl>
              <div className={styles.actions}>
                <Link href={`/batches/${batch.id}`} className={styles.link}>
                  {TEXT.log}
                </Link>
                <button
                  type="button"
                  className={styles.button}
                  disabled={view.pending.has(batch.id)}
                  onClick={() => void controller.restore({ id: batch.id, version: batch.version, body: batch.body })}
                >
                  {view.pending.has(batch.id) ? TEXT.restoring : TEXT.restore}
                </button>
              </div>
              {view.blocked.has(batch.id) && <p className={styles.blocked}>{TEXT.blocked}</p>}
              {view.failed.has(batch.id) && <p className={styles.blocked}>{TEXT.failed}</p>}
            </li>
          ))}
        </ul>
      )}
      <Link href="/batches/finished" className={styles.link}>
        {TEXT.back}
      </Link>
    </>
  );
}
