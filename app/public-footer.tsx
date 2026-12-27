import Link from "next/link";
import type { UiVersion } from "../lib/ui-version";
import v1Styles from "./nav.module.css";
import v2Styles from "./public-footer.module.css";
import { UiSwitch } from "./ui-switch";

const REPO = "https://github.com/ilpo00/krausenbrew";

export function PublicFooter({ ui }: { ui: UiVersion }) {
  const styles = ui === "2" ? v2Styles : v1Styles;
  return (
    <footer className={styles.footer}>
      <nav aria-label="Footer">
        <ul className={styles.list}>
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
      <div className={styles.footerSwitch}>
        <UiSwitch initial={ui} />
      </div>
    </footer>
  );
}
