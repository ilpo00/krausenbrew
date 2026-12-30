import type { KeyboardEvent } from "react";
import { TEXT } from "./messages";
import styles from "./recipe-editor.module.css";

type Props = { from?: number; to?: number; onScale: () => void; onKeep: () => void };

export function BatchScaleQuestion({ from, to, onScale, onKeep }: Props) {
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onKeep();
    }
  }

  return (
    <div role="group" aria-labelledby="batch-scale-title" className={styles.scale} onKeyDown={onKeyDown}>
      <p id="batch-scale-title" className={styles.previewTitle}>
        {TEXT.batchScaleQuestion}
      </p>
      {from !== undefined && to !== undefined && (
        <p className={styles.help}>
          You changed the batch from {from} L to {to} L.
        </p>
      )}
      <div className={styles.lineActions}>
        <button type="button" className={styles.secondary} onClick={onScale}>
          {TEXT.batchScale}
        </button>
        <button type="button" className={styles.secondary} onClick={onKeep}>
          {TEXT.batchKeep}
        </button>
      </div>
    </div>
  );
}

export function BatchScaleNote({ shown }: { shown: boolean }) {
  return (
    <div role="status">
      {shown && <p className={styles.notice}>{TEXT.batchKeptNote}</p>}
    </div>
  );
}
