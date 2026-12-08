import { starters } from "@krausenbrew/catalog";
import Link from "next/link";
import styles from "./starters.module.css";

export default function StartersPage() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Starter recipes</h1>
      <p className={styles.lede}>Pick one, see what goes in it, and start your own copy.</p>
      <ul className={styles.cards}>
        {starters.map((starter) => (
          <li key={starter.slug} className={styles.card}>
            <p className={styles.eyebrow}>{starter.style}</p>
            <h2 className={styles.cardTitle}>
              <Link href={`/starters/${starter.slug}`} className={styles.cardLink}>
                {starter.name}
              </Link>
            </h2>
            <p className={styles.blurb}>{starter.blurb}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
