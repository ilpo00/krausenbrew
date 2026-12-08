import Link from "next/link";
import styles from "./nav.module.css";

const REPO = "https://github.com/ilpo00/krausenbrew";

export function PublicFooter() {
  return (
    <footer className={styles.footer}>
      <nav aria-label="Footer">
        <ul className={`${styles.list} ${styles.wrap}`}>
          <li>
            <a href={REPO} className={styles.link}>
              How it&apos;s built
            </a>
          </li>
          <li>
            <a href={`${REPO}/blob/main/docs/phase-2/ingredient-data-sources.md`} className={styles.link}>
              Ingredient data and sources
            </a>
          </li>
          <li>
            <Link href="/sign-in" className={styles.link}>
              Sign in
            </Link>
          </li>
        </ul>
      </nav>
    </footer>
  );
}
