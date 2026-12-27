import styles from "./public-v2.module.css";

export const SOURCES = "https://github.com/ilpo00/krausenbrew/blob/main/docs/phase-2/ingredient-data-sources.md#8-bundled-datasets";

export function DataNote() {
  return (
    <p className={styles.note}>
      Ingredient values are typical, not yet checked against a cited source. <a href={SOURCES}>Where these values come from</a>
    </p>
  );
}
