"use client";

import { useRef, useState, type FormEvent } from "react";
import { parseGravity, type ReadingRole } from "../../../lib/batch/reading";
import { TEXT } from "./messages";
import styles from "./batch.module.css";

export type AddReading = (role: ReadingRole, gravitySg: number, measuredAt: string) => Promise<boolean>;

function localInputValue(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function ReadingForm({ add }: { add: AddReading }) {
  const [role, setRole] = useState<ReadingRole>("og");
  const [gravity, setGravity] = useState("");
  const [time, setTime] = useState(() => localInputValue(new Date()));
  const [gravityError, setGravityError] = useState(false);
  const [timeError, setTimeError] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const gravityRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const failedRef = useRef<HTMLParagraphElement>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const parsed = parseGravity(gravity);
    const measured = new Date(time);
    const invalidTime = time === "" || Number.isNaN(measured.getTime());
    setGravityError(!parsed.ok);
    setTimeError(invalidTime);
    setFailed(false);
    if (!parsed.ok) {
      gravityRef.current?.focus();
      return;
    }
    if (invalidTime) {
      timeRef.current?.focus();
      return;
    }
    setBusy(true);
    const added = await add(role, parsed.value, measured.toISOString());
    setBusy(false);
    if (added) {
      setGravity("");
      setTime(localInputValue(new Date()));
    } else {
      setFailed(true);
      setTimeout(() => failedRef.current?.focus(), 0);
    }
  }

  return (
    <form onSubmit={submit} noValidate className={styles.panel} aria-labelledby="add-reading-title">
      <h3 id="add-reading-title" className={styles.panelTitle}>
        {TEXT.addTitle}
      </h3>
      <div className={styles.grid}>
        <div className={styles.field}>
          <label htmlFor="reading-kind" className={styles.label}>
            {TEXT.kind}
          </label>
          <select id="reading-kind" className={styles.select} value={role} onChange={(event) => setRole(event.target.value as ReadingRole)}>
            <option value="og">Original gravity (OG)</option>
            <option value="fg">Final gravity (FG)</option>
          </select>
        </div>
        <div className={styles.field}>
          <label htmlFor="reading-gravity" className={styles.label}>
            {TEXT.gravity} (SG)
          </label>
          <input
            id="reading-gravity"
            ref={gravityRef}
            inputMode="decimal"
            autoComplete="off"
            placeholder="1.050"
            className={gravityError ? `${styles.input} ${styles.invalid}` : styles.input}
            aria-invalid={gravityError ? true : undefined}
            aria-describedby={gravityError ? "reading-gravity-error" : undefined}
            value={gravity}
            onChange={(event) => {
              setGravity(event.target.value);
              if (gravityError && parseGravity(event.target.value).ok) setGravityError(false);
            }}
          />
          {gravityError && (
            <p id="reading-gravity-error" className={styles.fieldError}>
              {TEXT.gravityError}
            </p>
          )}
        </div>
        <div className={styles.field}>
          <label htmlFor="reading-time" className={styles.label}>
            {TEXT.measuredAt}
          </label>
          <input
            id="reading-time"
            ref={timeRef}
            type="datetime-local"
            className={timeError ? `${styles.input} ${styles.invalid}` : styles.input}
            aria-invalid={timeError ? true : undefined}
            aria-describedby={timeError ? "reading-time-error" : undefined}
            value={time}
            onChange={(event) => {
              setTime(event.target.value);
              if (timeError) setTimeError(false);
            }}
          />
          {timeError && (
            <p id="reading-time-error" className={styles.fieldError}>
              {TEXT.timeError}
            </p>
          )}
        </div>
      </div>
      <button type="submit" className={styles.button} aria-disabled={busy ? true : undefined}>
        {busy ? TEXT.adding : TEXT.add}
      </button>
      {failed && (
        <p ref={failedRef} tabIndex={-1} role="alert" className={styles.notice}>
          {TEXT.addFailed}
        </p>
      )}
    </form>
  );
}
