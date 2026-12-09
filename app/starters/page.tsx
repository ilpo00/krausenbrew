import { starters } from "@krausenbrew/catalog";
import Link from "next/link";
import { PRESET } from "../../lib/equipment/preset";
import { computeNumbers } from "../../lib/recipe/calc";
import { starterToBody } from "../../lib/recipe/starter";
import { numberRows } from "../recipes/[id]/number-rows";
import styles from "./starters.module.css";

const CARD_NUMBERS = ["og", "ibu", "abv"];

export default function StartersPage() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Starter recipes</h1>
      <p className={styles.lede}>Pick one, see what goes in it, and start your own copy.</p>
      <ul className={styles.cards}>
        {starters.map((starter) => {
          const rows = numberRows(computeNumbers(starterToBody(starter), PRESET)).filter((row) => CARD_NUMBERS.includes(row.id));
          return (
            <li key={starter.slug} className={styles.card}>
              <p className={styles.eyebrow}>{starter.style}</p>
              <h2 className={styles.cardTitle}>
                <Link href={`/starters/${starter.slug}`} className={styles.cardLink}>
                  {starter.name}
                </Link>
              </h2>
              <p className={styles.blurb}>{starter.blurb}</p>
              <dl className={styles.cardNumbers}>
                {rows.map((row) => (
                  <div key={row.id}>
                    <dt>{row.label}</dt>
                    <dd data-testid={`card-${row.id}`}>{row.value ?? "–"}</dd>
                  </div>
                ))}
              </dl>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
