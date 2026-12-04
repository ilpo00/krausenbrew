"use client";

import { useRef, useState } from "react";
import { TEXT } from "./messages";
import styles from "./shopping-list.module.css";

export async function copyText(text: string, write: (text: string) => Promise<void>): Promise<string> {
  try {
    await write(text);
    return TEXT.copied;
  } catch {
    return TEXT.copyFailed;
  }
}

export function ListActions({ text, empty }: { text: string; empty: boolean }) {
  const copyRef = useRef<HTMLButtonElement>(null);
  const [status, setStatus] = useState("");

  async function copy() {
    if (empty) return;
    setStatus(await copyText(text, (value) => navigator.clipboard.writeText(value)));
    copyRef.current?.focus();
  }

  function print() {
    if (!empty) window.print();
  }

  return (
    <div className={styles.actions} role="group" aria-label={TEXT.actionsLabel}>
      <button ref={copyRef} type="button" className={styles.button} aria-disabled={empty} aria-describedby={empty ? "list-reason" : undefined} onClick={copy}>
        {TEXT.copy}
      </button>
      <button type="button" className={styles.button} aria-disabled={empty} aria-describedby={empty ? "list-reason" : undefined} onClick={print}>
        {TEXT.print}
      </button>
      {empty && (
        <p id="list-reason" className={styles.help}>
          {TEXT.emptyReason}
        </p>
      )}
      <p role="status" aria-live="polite" className={styles.help} data-testid="copy-status">
        {status}
      </p>
    </div>
  );
}
