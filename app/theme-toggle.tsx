"use client";

import { effectiveTheme, setTheme } from "../lib/theme";
import styles from "./nav.module.css";

export function ThemeToggle() {
  return (
    <button type="button" className={styles.theme} onClick={() => setTheme(effectiveTheme() === "dark" ? "light" : "dark")}>
      <span className={styles.toDark}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
        </svg>
        <span className={styles.hidden}>Switch to dark theme</span>
      </span>
      <span className={styles.toLight}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
        </svg>
        <span className={styles.hidden}>Switch to light theme</span>
      </span>
    </button>
  );
}
