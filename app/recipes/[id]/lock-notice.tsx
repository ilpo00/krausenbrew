import { TEXT } from "./messages";
import styles from "./recipe-editor.module.css";

export const LOCK_NOTICE_ID = "recipe-lock-notice";

type Props = { asking: boolean; onTakeOver: () => void };

export function LockNotice({ asking, onTakeOver }: Props) {
  return (
    <div id={LOCK_NOTICE_ID} role="status" tabIndex={-1} className={`${styles.notice} ${styles.lockNotice}`}>
      <p className={styles.lockText}>{asking ? TEXT.lockedAsking : TEXT.lockedNotice}</p>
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
