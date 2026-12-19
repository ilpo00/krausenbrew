import styles from "./recipe-editor.module.css";

function renderOption<T extends string>(option: { value: T; label: string }) {
  return (
    <option key={option.value} value={option.value}>
      {option.label}
    </option>
  );
}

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
  options: readonly { value: T; label: string; group?: string }[];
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
        {options
          .filter((option) => !option.group)
          .map(renderOption)}
        {[...new Set(options.flatMap((option) => (option.group ? [option.group] : [])))].map((group) => (
          <optgroup key={group} label={group}>
            {options.filter((option) => option.group === group).map(renderOption)}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
