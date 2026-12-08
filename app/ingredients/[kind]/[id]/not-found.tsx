import Link from "next/link";
import styles from "../../../starters/starters.module.css";
import own from "../../ingredients.module.css";

export default function IngredientNotFound() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>We couldn&apos;t find this ingredient</h1>
      <ul className={own.links}>
        <li>
          <Link href="/ingredients">All ingredients</Link>
        </li>
        <li>
          <Link href="/starters">Starter recipes</Link>
        </li>
      </ul>
    </main>
  );
}
