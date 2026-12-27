"use client";

import Link from "next/link";
import type { BatchSummary } from "../../../lib/batch/repository";
import { TEXT } from "./messages";
import { useBrew, type BrewResult } from "./use-brew";
import styles from "./recipe-editor.module.css";

type Props = { canBrew: boolean; readOnly?: boolean; batches: BatchSummary[] | null; brew: () => Promise<BrewResult> };

const formatDay = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const formatCreated = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

function batchLabel(batch: BatchSummary): string {
  if (batch.brewDate) return `Brew date ${formatDay.format(new Date(`${batch.brewDate}T00:00:00Z`))}`;
  return `Started ${formatCreated.format(new Date(batch.createdAt))}`;
}

export function BatchSection({ canBrew, readOnly = false, batches, brew }: Props) {
  const { start, notice, label, disabled, reason, failure } = useBrew({ canBrew, readOnly, brew });

  return (
    <section aria-labelledby="batches-title" className={styles.group}>
      <h2 id="batches-title" className={styles.subtitle}>
        {TEXT.batchesTitle}
      </h2>
      <div>
        <button
          type="button"
          className={styles.secondary}
          aria-disabled={disabled ? true : undefined}
          aria-describedby={reason ? "brew-reason" : undefined}
          onClick={start}
        >
          {label}
        </button>
      </div>
      {reason && (
        <p id="brew-reason" className={styles.help}>
          {reason}
        </p>
      )}
      {failure && (
        <p ref={notice} tabIndex={-1} role="alert" className={styles.notice}>
          {failure}
        </p>
      )}
      {batches === null ? (
        <p className={styles.help}>{TEXT.batchesFailed}</p>
      ) : batches.length === 0 ? (
        <p className={styles.help}>{TEXT.noBatches}</p>
      ) : (
        <ul className={styles.lines}>
          {batches.map((batch) => (
            <li key={batch.id} className={styles.lineHead}>
              <Link href={`/batches/${batch.id}`} className={styles.waterLink}>
                {batchLabel(batch)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
