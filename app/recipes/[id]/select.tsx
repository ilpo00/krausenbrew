import styles from "./recipe-editor.module.css";

export function Select<T extends string>({
  id,
  label,
  labelledBy,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  labelledBy?: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className={styles.field}>
      <label id={`${id}-label`} htmlFor={id} className={styles.label}>
        {label}
      </label>
      <select
        id={id}
        name={id}
        aria-labelledby={labelledBy ? `${labelledBy} ${id}-label` : undefined}
        className={styles.select}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
