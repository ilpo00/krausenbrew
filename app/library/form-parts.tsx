import type { ReactNode, Ref } from "react";
import styles from "./library.module.css";

type NoticeProps = {
  ref: Ref<HTMLDivElement>;
  role: "status" | "alert";
  tone: "neutral" | "warn";
  children: ReactNode;
};

export function Notice({ ref, role, tone, children }: NoticeProps) {
  return (
    <div ref={ref} tabIndex={-1} role={role} className={tone === "warn" ? styles.warnNotice : styles.notice}>
      {children}
    </div>
  );
}

type NumberRowProps = {
  id: string;
  label: string;
  unit: string;
  help?: string;
  value: string;
  error?: string;
  busy: boolean;
  inputRef: (node: HTMLInputElement | null) => void;
  onChange: (text: string) => void;
};

export function NumberRow({ id, label, unit, help, value, error, busy, inputRef, onChange }: NumberRowProps) {
  const describedBy = [help ? `${id}-help` : null, error ? `${id}-error` : null].filter(Boolean).join(" ");
  return (
    <div>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <div className={styles.control}>
        <input
          id={id}
          ref={inputRef}
          name={id}
          inputMode="decimal"
          autoComplete="off"
          readOnly={busy}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={error ? `${styles.input} ${styles.invalid}` : styles.input}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className={styles.unit}>{unit}</span>
      </div>
      {help && (
        <p id={`${id}-help`} className={styles.help}>
          {help}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className={styles.fieldError}>
          {error}
        </p>
      )}
    </div>
  );
}
