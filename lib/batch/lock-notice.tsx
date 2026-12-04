import type { AskProgress } from "../outbox/use-doc-lock";
import styles from "./lock-notice.module.css";

export const LOCK_NOTICE_ID = "batch-lock-notice";

export const LOCK_TEXT = {
  notice: "This batch is open for editing in another tab. Changes made there may not show here until you take over.",
  noBatch: "This batch is open in another tab. Take over to see it here.",
  readOnlyCue: "Read-only: this batch is open in another tab.",
  takeOver: "Open in another tab: edit here instead",
  asking: "Asking the other tab to hand over…",
  refused: "The other tab has a change it hasn't saved yet. Keep it open, and try again once it shows Saved.",
  slow: "The other tab hasn't handed over yet. If it shows Saved, close it and this tab will switch to editing. If it doesn't, keep it open so its change isn't lost.",
} as const;

export function lockMessage(progress: AskProgress, hasBatch: boolean): string {
  if (progress === "refused") return LOCK_TEXT.refused;
  if (progress === "slow") return LOCK_TEXT.slow;
  if (progress === "asking") return LOCK_TEXT.asking;
  return hasBatch ? LOCK_TEXT.notice : LOCK_TEXT.noBatch;
}

type Props = { progress: AskProgress; hasBatch: boolean; onTakeOver: () => void };

export function LockNotice({ progress, hasBatch, onTakeOver }: Props) {
  return (
    <div id={LOCK_NOTICE_ID} role="status" tabIndex={-1} className={styles.notice}>
      <p className={styles.text}>{lockMessage(progress, hasBatch)}</p>
      <button
        type="button"
        className={styles.button}
        aria-disabled={progress === "asking" ? true : undefined}
        onClick={progress === "asking" ? undefined : onTakeOver}
      >
        {LOCK_TEXT.takeOver}
      </button>
    </div>
  );
}

export function ReadOnlyFrame({ writable, children }: { writable: boolean; children: React.ReactNode }) {
  return (
    <fieldset disabled={!writable} className={styles.readOnly}>
      {children}
    </fieldset>
  );
}
