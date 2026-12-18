import Link from "next/link";
import { shoppingListText, type ShoppingList } from "../../../../lib/batch/shopping-list";
import { ListActions } from "./actions";
import { TEXT } from "./messages";
import styles from "./shopping-list.module.css";

export function ShoppingListView({ name, batchId, list }: { name: string; batchId: string; list: ShoppingList }) {
  const empty = list.length === 0;
  return (
    <>
      <h1 className={styles.title}>
        {TEXT.title}: {name}
      </h1>
      <p className={styles.meta}>
        <Link className={styles.link} href={`/batches/${batchId}`}>
          {TEXT.backToBatch}
        </Link>
      </p>
      <p className={styles.help}>{TEXT.frozenNote}</p>
      <ListActions text={shoppingListText(list)} empty={empty} />
      {empty ? (
        <p className={styles.notice}>{TEXT.empty}</p>
      ) : (
        <div data-testid="shopping-list">
          {list.map((group) => (
            <section key={group.title} aria-labelledby={`group-${group.title}`.replace(/\s/g, "-")} className={styles.group}>
              <h2 id={`group-${group.title}`.replace(/\s/g, "-")} className={styles.subtitle}>
                {group.title}
              </h2>
              <ul className={styles.rows}>
                {group.rows.map((row, index) => (
                  <li key={index} className={styles.row}>
                    <span>{row.name}</span>
                    <span className={styles.amount}>{row.amount}</span>
                    {row.additions && (
                      <ul className={styles.additions}>
                        {row.additions.map((addition, at) => (
                          <li key={at} className={styles.addition}>
                            <span>{addition.label}</span>
                            <span className={styles.amount}>{addition.amount}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
