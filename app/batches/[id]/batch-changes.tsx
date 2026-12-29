import type { BatchBody } from "../../../lib/batch/body";
import { bitterness, hopChanges } from "../../../lib/batch/changes";
import { hopAmount } from "../../../lib/batch/format";
import type { HopLine } from "../../../lib/recipe/body";
import { format } from "../../../lib/recipe/style-fit";
import { TEXT } from "./messages";
import styles from "./batch.module.css";

const describe = (line: HopLine) =>
  `${line.name} ${hopAmount(line.massG)}, ${line.alphaAcidPercent}% alpha${line.use === "boil" || line.use === "hopStand" ? `, ${line.timeMin} min` : ""}`;

export function BatchChanges({ body }: { body: BatchBody }) {
  const changes = hopChanges(body);
  if (changes.length === 0) return null;
  const numbers = bitterness(body);
  return (
    <section aria-labelledby="changes-title" className={styles.group}>
      <h2 id="changes-title" className={styles.subtitle}>
        {TEXT.changesTitle}
      </h2>
      <ul className={styles.readings}>
        {changes.map((change) => (
          <li key={change.id} className={styles.reading}>
            {change.planned ? TEXT.changed(describe(change.planned), describe(change.brewed)) : TEXT.added(describe(change.brewed))}
          </li>
        ))}
      </ul>
      {numbers && <p className={styles.help}>{TEXT.changedBitterness(format("ibu", numbers.brewed), format("ibu", numbers.planned))}</p>}
    </section>
  );
}
