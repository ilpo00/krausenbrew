"use client";

import { useSyncExternalStore } from "react";
import { setTheme, themeChoice, type ThemeChoice } from "../../lib/theme";
import styles from "./account.module.css";

const CHOICES: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "Same as this device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

export function Appearance() {
  const choice = useSyncExternalStore(subscribe, themeChoice, () => null);
  return (
    <fieldset className={styles.appearance}>
      <legend className={styles.subtitle}>Appearance</legend>
      {CHOICES.map(({ value, label }) => (
        <label key={value} className={styles.choice}>
          <input type="radio" name="theme" value={value} checked={choice === value} onChange={() => setTheme(value)} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}
