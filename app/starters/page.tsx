import { starters } from "@krausenbrew/catalog";
import Link from "next/link";
import { PRESET } from "../../lib/equipment/preset";
import { computeNumbers } from "../../lib/recipe/calc";
import { starterToBody } from "../../lib/recipe/starter";
import { beerGround } from "../beer-ground";
import { DataNote } from "../data-note";
import pub from "../public-v2.module.css";
import { numberRows } from "../recipes/[id]/number-rows";
import { isV2 } from "../ui-v2";
import v2Page from "../v2-page.module.css";
import styles from "./starters.module.css";

const CARD_NUMBERS = ["og", "ibu", "abv"];

export default async function StartersPage() {
  const v2 = await isV2();
  return (
    <main className={v2 ? `${v2Page.page} ${pub.page}` : styles.page}>
      <h1 className={styles.title}>Starter recipes</h1>
      <p className={styles.lede}>Pick one, see what goes in it, and start your own copy.</p>
      <ul className={styles.cards}>
        {starters.map((starter) => {
          const numbers = computeNumbers(starterToBody(starter), PRESET);
          const rows = numberRows(numbers).filter((row) => CARD_NUMBERS.includes(row.id));
          return (
            <li key={starter.slug} className={v2 ? pub.card : styles.card} {...(v2 && beerGround(numbers?.ebc ?? null))}>
              {!v2 && <p className={styles.eyebrow}>{starter.style}</p>}
              <h2 className={styles.cardTitle}>
                <Link href={`/starters/${starter.slug}`} className={styles.cardLink}>
                  {starter.name}
                </Link>
              </h2>
              {v2 && <p className={pub.style}>{starter.style}</p>}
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
      {v2 && <DataNote />}
    </main>
  );
}
