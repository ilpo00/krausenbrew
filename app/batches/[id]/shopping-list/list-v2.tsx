import Link from "next/link";
import { shoppingListText, type ShoppingList, type ShoppingRow } from "../../../../lib/batch/shopping-list";
import { ListActions } from "./actions";
import { TEXT } from "./messages";
import styles from "./shopping-list-v2.module.css";

function Line({ row }: { row: ShoppingRow }) {
  return (
    <>
      <span className={styles.name}>{row.name}</span>
      <span className={styles.amount}>{row.amount}</span>
    </>
  );
}

function Item({ row }: { row: ShoppingRow }) {
  if (!row.additions)
    return (
      <div className={styles.line}>
        <Line row={row} />
      </div>
    );
  return (
    <details className={styles.hop}>
      <summary className={styles.line}>
        <Line row={row} />
        <svg className={styles.chevron} viewBox="0 0 14 14" aria-hidden="true">
          <path d="M2 5l5 5 5-5" />
        </svg>
      </summary>
      <ul className={styles.additions}>
        {row.additions.map((addition, at) => (
          <li key={at} className={styles.addition}>
            <span>{addition.label}</span>
            <span>{addition.amount}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function ShoppingListViewV2({ name, batchId, list }: { name: string; batchId: string; list: ShoppingList }) {
  const empty = list.length === 0;
  return (
    <>
      <Link className={styles.back} href={`/batches/${batchId}`}>
        {TEXT.backToBatch}
      </Link>
      <h1 className={styles.title}>
        {TEXT.title}: {name}
      </h1>
      <ListActions text={shoppingListText(list)} empty={empty} />
      {empty ? (
        <p className={styles.empty}>{TEXT.empty}</p>
      ) : (
        <div data-testid="shopping-list">
          {list.map((group) => (
            <section key={group.title} aria-labelledby={`group-${group.title}`.replace(/\s/g, "-")}>
              <h2 id={`group-${group.title}`.replace(/\s/g, "-")} className={styles.group}>
                {group.title}
              </h2>
              <ul className={styles.rows}>
                {group.rows.map((row, index) => (
                  <li key={index}>
                    <Item row={row} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <details className={styles.note}>
        <summary>{TEXT.noteTitle}</summary>
        <p>{TEXT.frozenNote}</p>
      </details>
    </>
  );
}
