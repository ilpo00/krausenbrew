"use client";

import { useEffect, useRef, useState } from "react";
import { SLOTS, type TapSlot } from "../../../lib/tap/repository";
import { TEXT } from "./messages";
import styles from "./batch.module.css";

export type TapActions = {
  put: (slot: TapSlot) => Promise<boolean>;
  takeOff: (slot: TapSlot) => Promise<boolean>;
};

export const TAP_TITLE_ID = "tap-title";

type Message = { text: string; failed: boolean };

export function TapSection({ initialSlot, actions, inRow }: { initialSlot: TapSlot | null; actions: TapActions; inRow?: boolean }) {
  const [slot, setSlot] = useState<TapSlot | null>(initialSlot);
  const [choice, setChoice] = useState<TapSlot>(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    document.getElementById(TAP_TITLE_ID)?.focus();
  }, [message]);

  async function change(run: () => Promise<boolean>, done: () => { next: TapSlot | null; text: string }) {
    if (busy) return;
    setBusy(true);
    const ok = await run();
    setBusy(false);
    if (!ok) return setMessage({ text: TEXT.tapFailed, failed: true });
    const { next, text } = done();
    moved.current = next === null;
    setSlot(next);
    setMessage({ text, failed: false });
  }

  return (
    <section aria-labelledby={TAP_TITLE_ID} className={styles.group}>
      {!inRow && (
        <h2 id={TAP_TITLE_ID} tabIndex={-1} className={styles.subtitle}>
          {TEXT.tapTitle}
        </h2>
      )}
      <p className={styles.help}>{slot === null ? TEXT.tapNotOn : TEXT.tapOn(slot)}</p>
      <div className={styles.field}>
        <label htmlFor="tap-choice" className={styles.label}>
          {TEXT.tapChoice}
        </label>
        <select
          id="tap-choice"
          className={styles.select}
          value={choice}
          onChange={(event) => setChoice(Number(event.target.value) as TapSlot)}
        >
          {SLOTS.map((value) => (
            <option key={value} value={value}>
              {TEXT.tapSlot(value)}
            </option>
          ))}
        </select>
      </div>
      <div className={styles.buttons}>
        <button
          type="button"
          className={styles.button}
          aria-disabled={busy ? true : undefined}
          onClick={() => change(() => actions.put(choice), () => ({ next: choice, text: TEXT.tapPutDone(choice) }))}
        >
          {TEXT.tapPut}
        </button>
        {slot !== null && (
          <button
            type="button"
            className={`${styles.button} ${styles.quiet}`}
            aria-disabled={busy ? true : undefined}
            onClick={() => change(() => actions.takeOff(slot), () => ({ next: null, text: TEXT.tapTakenOff(slot) }))}
          >
            {TEXT.tapTakeOff(slot)}
          </button>
        )}
      </div>
      <p role="status" className={message?.failed ? styles.alert : styles.help}>
        {message?.text}
      </p>
    </section>
  );
}
