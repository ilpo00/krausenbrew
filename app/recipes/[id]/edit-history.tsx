import { TEXT } from "./messages";
import styles from "./recipe-editor.module.css";

export const HISTORY_HEADING_ID = "history-heading";
export const HISTORY_UNDO_ID = "history-undo";
export const HISTORY_REDO_ID = "history-redo";
const REASON_ID = "history-reason";

export const historyStepId = (id: number) => `history-step-${id}`;

export type HistoryEntry = { id: number; label: string };

type Props = {
  entries: HistoryEntry[];
  writable: boolean;
  canUndo: boolean;
  canRedo: boolean;
  open: boolean;
  onToggle: (open: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
  onJump: (id: number) => void;
};

export function historyReason(writable: boolean, canUndo: boolean, canRedo: boolean): string | null {
  if (!writable) return TEXT.historyReadOnly;
  if (!canUndo && !canRedo) return TEXT.historyNothing;
  if (!canUndo) return TEXT.historyNoUndo;
  if (!canRedo) return TEXT.historyNoRedo;
  return null;
}

export function EditHistory({ entries, writable, canUndo, canRedo, open, onToggle, onUndo, onRedo, onJump }: Props) {
  const reason = historyReason(writable, canUndo, canRedo);
  const describedBy = reason ? REASON_ID : undefined;
  return (
    <>
      <div className={styles.historyBar}>
        <button
          type="button"
          id={HISTORY_UNDO_ID}
          className={styles.secondary}
          disabled={!writable || !canUndo}
          aria-describedby={!writable || !canUndo ? describedBy : undefined}
          onClick={onUndo}
        >
          {TEXT.historyUndo}
        </button>
        <button
          type="button"
          id={HISTORY_REDO_ID}
          className={styles.secondary}
          disabled={!writable || !canRedo}
          aria-describedby={!writable || !canRedo ? describedBy : undefined}
          onClick={onRedo}
        >
          {TEXT.historyRedo}
        </button>
        {reason && (
          <p id={REASON_ID} className={styles.historyReason}>
            {reason}
          </p>
        )}
      </div>
      {entries.length > 0 && (
        <details className={styles.history} open={open}>
          <summary
            onClick={(event) => {
              event.preventDefault();
              onToggle(!open);
            }}
          >
            <h2 id={HISTORY_HEADING_ID} tabIndex={-1} className={styles.historyTitle}>
              {TEXT.historyTitle} ({entries.length})
            </h2>
          </summary>
          {open && (
            <>
              <ul className={styles.historyList}>
                {entries.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      id={historyStepId(entry.id)}
                      className={`${styles.secondary} ${styles.historyEntry}`}
                      disabled={!writable}
                      aria-describedby={!writable ? REASON_ID : undefined}
                      onClick={() => onJump(entry.id)}
                    >
                      {entry.label}
                    </button>
                  </li>
                ))}
              </ul>
              <p className={styles.help}>{TEXT.historyHint}</p>
            </>
          )}
        </details>
      )}
    </>
  );
}
