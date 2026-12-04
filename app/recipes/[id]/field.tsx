"use client";

import { useState, type KeyboardEvent } from "react";
import styles from "./recipe-editor.module.css";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

type Props<T> = {
  id: string;
  label: string;
  labelledBy?: string;
  unit?: string;
  hideLabel?: boolean;
  initial: string;
  text?: boolean;
  maxLength?: number;
  inputMode?: "numeric";
  parse: (text: string) => Result<T>;
  onStage: (value: T) => void;
  onCommit: (value: T) => void;
  onEnter?: () => void;
};

export function Field<T>({ id, label, labelledBy, unit, hideLabel, initial, text: isText, maxLength, inputMode, parse, onStage, onCommit, onEnter }: Props<T>) {
  const [text, setText] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  function commit(): boolean {
    const parsed = parse(text);
    if (!parsed.ok) {
      setError(parsed.error);
      return false;
    }
    setError(null);
    onCommit(parsed.value);
    return true;
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (commit()) onEnter?.();
  }

  return (
    <div className={styles.field}>
      <label id={`${id}-label`} htmlFor={id} className={hideLabel ? styles.srOnly : styles.label}>
        {label}
      </label>
      <div className={styles.control}>
        <input
          id={id}
          name={id}
          inputMode={isText ? "text" : (inputMode ?? "decimal")}
          maxLength={isText ? (maxLength ?? 100) : undefined}
          autoComplete="off"
          aria-labelledby={labelledBy ? `${labelledBy} ${id}-label` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={error ? `${styles.input} ${styles.invalid}` : styles.input}
          value={text}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            const parsed = parse(next);
            if (parsed.ok) {
              setError(null);
              onStage(parsed.value);
            }
          }}
          onFocus={(event) => event.target.select()}
          onBlur={commit}
          onKeyDown={onKeyDown}
        />
        {unit && <span className={styles.unit}>{unit}</span>}
      </div>
      {error && (
        <p id={`${id}-error`} className={styles.fieldError}>
          {error}
        </p>
      )}
    </div>
  );
}
