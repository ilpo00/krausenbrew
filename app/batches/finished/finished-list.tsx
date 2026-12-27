import Link from "next/link";
import { STATUS_LABELS } from "../../../lib/batch/body";
import type { RecentBatch } from "../../../lib/batch/repository";
import v1Styles from "./finished.module.css";
import v2Styles from "./finished-v2.module.css";

const formatBrewDate = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export function FinishedList({ batches, v2 = false }: { batches: RecentBatch[] | null; v2?: boolean }) {
  const styles = v2 ? v2Styles : v1Styles;
  return (
    <>
      <h1 className={styles.title}>Finished batches</h1>
      {batches === null ? (
        <p role="alert" className={styles.notice}>
          Couldn&apos;t load your finished batches. Reload the page to try again.
        </p>
      ) : batches.length === 0 ? (
        <p className={styles.notice}>No finished batches yet. Open a batch and choose Mark as finished.</p>
      ) : (
        <ul className={styles.list}>
          {batches.map((batch) => (
            <li key={batch.id} className={styles.item}>
              <h2 className={styles.name}>{batch.body.recipe_snapshot.recipe.name}</h2>
              <dl className={styles.strip}>
                <div>
                  <dt>Brew date</dt>
                  <dd>
                    {batch.brewDate ? (
                      <time dateTime={batch.brewDate}>{formatBrewDate.format(new Date(`${batch.brewDate}T00:00:00Z`))}</time>
                    ) : (
                      "No brew date"
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{STATUS_LABELS[batch.body.status]}</dd>
                </div>
              </dl>
              <Link href={`/batches/${batch.id}`} className={styles.link}>
                Batch log
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href="/batches/archived" className={styles.link}>
        Archived batches
      </Link>
      <Link href="/" className={styles.link}>
        Back to the dashboard
      </Link>
    </>
  );
}
