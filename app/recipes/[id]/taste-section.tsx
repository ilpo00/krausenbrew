import { TASTE_KEYS, type RecipeBody, type TasteKey } from "../../../lib/recipe/body";
import { TASTE_LABELS, TASTE_SCALE, setTaste } from "../../../lib/recipe/taste";
import { Select } from "./select";
import { TEXT } from "./messages";
import type { EditMode } from "./recipe-view";
import styles from "./recipe-editor.module.css";

type Edit = (update: (body: RecipeBody) => RecipeBody, mode: EditMode) => void;

const UNSET = "";

export const tasteId = (key: TasteKey) => `taste-${key}`;

export function TasteSection({ body, edit }: { body: RecipeBody; edit: Edit }) {
  return (
    <section aria-labelledby="taste-title" className={styles.group}>
      <h2 id="taste-title" className={styles.subtitle}>
        {TEXT.tasteTitle}
      </h2>
      <p className={styles.help}>{TEXT.tasteHint}</p>
      <div className={styles.grid}>
        {TASTE_KEYS.map((key) => (
          <Select
            key={key}
            id={tasteId(key)}
            label={TASTE_LABELS[key]}
            value={String(body.taste?.[key] ?? UNSET)}
            options={[{ value: UNSET, label: TEXT.tasteUnset }, ...TASTE_SCALE.map((scale) => ({ value: String(scale), label: String(scale) }))]}
            onChange={(value) => edit((current) => setTaste(current, key, value === UNSET ? null : Number(value)), "now")}
          />
        ))}
      </div>
    </section>
  );
}
