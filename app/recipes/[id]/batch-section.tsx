"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { BatchSummary } from "../../../lib/batch/repository";
import { STATUS_LABEL } from "../../batches/[id]/messages";
import { TEXT } from "./messages";
import styles from "./recipe-editor.module.css";

export type BrewResult = { ok: true; id: string } | { ok: false; reason: "unsaved" | "failed" };

type Props = { canBrew: boolean; readOnly?: boolean; batches: BatchSummary[] | null; brew: () => Promise<BrewResult> };

const formatDay = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const formatCreated = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

function batchLabel(batch: BatchSummary): string {
  if (batch.brewDate) return `Brew date ${formatDay.format(new Date(`${batch.brewDate}T00:00:00Z`))}`;
  return `Started ${formatCreated.format(new Date(batch.createdAt))}`;
}

export function BatchSection({ canBrew, readOnly = false, batches, brew }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"unsaved" | "failed" | null>(null);
  const notice = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (problem) notice.current?.focus();
  }, [problem]);

  async function start() {
    if (busy || !canBrew || readOnly) return;
    setBusy(true);
    setProblem(null);
    let result: BrewResult;
    try {
      result = await brew();
    } catch {
      result = { ok: false, reason: "failed" };
    }
    if (result.ok) {
      router.push(`/batches/${result.id}`);
      return;
    }
    setProblem(result.reason);
    setBusy(false);
  }

  return (
    <section aria-labelledby="batches-title" className={styles.group}>
      <h2 id="batches-title" className={styles.subtitle}>
        {TEXT.batchesTitle}
      </h2>
      <div>
        <button
          type="button"
          className={styles.secondary}
          aria-disabled={busy || !canBrew || readOnly ? true : undefined}
          aria-describedby={readOnly || !canBrew ? "brew-reason" : undefined}
          onClick={start}
        >
          {busy ? TEXT.brewStarting : TEXT.brewThis}
        </button>
      </div>
      {(readOnly || !canBrew) && (
        <p id="brew-reason" className={styles.help}>
          {readOnly ? TEXT.brewReadOnly : TEXT.brewNeedsNumbers}
        </p>
      )}
      {problem && (
        <p ref={notice} tabIndex={-1} role="alert" className={styles.notice}>
          {problem === "unsaved" ? TEXT.brewUnsaved : TEXT.brewFailed}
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
              <span className={styles.marker}>{STATUS_LABEL[batch.status]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
