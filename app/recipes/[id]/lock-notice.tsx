import { TEXT } from "./messages";
import styles from "./recipe-editor.module.css";

export const LOCK_NOTICE_ID = "recipe-lock-notice";

export type AskProgress = "idle" | "asking" | "slow" | "refused";

type Props = { progress: AskProgress; hasRecipe: boolean; onTakeOver: () => void };

export function lockMessage(progress: AskProgress, hasRecipe: boolean): string {
  if (progress === "refused") return TEXT.lockedRefused;
  if (progress === "slow") return TEXT.lockedSlow;
  if (progress === "asking") return TEXT.lockedAsking;
  return hasRecipe ? TEXT.lockedNotice : TEXT.lockedNoRecipe;
}

export function LockNotice({ progress, hasRecipe, onTakeOver }: Props) {
  return (
    <div id={LOCK_NOTICE_ID} role="status" tabIndex={-1} className={`${styles.notice} ${styles.lockNotice}`}>
      <p className={styles.lockText}>{lockMessage(progress, hasRecipe)}</p>
      <button type="button" className={styles.secondary} onClick={onTakeOver}>
        {TEXT.lockedTakeOver}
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
