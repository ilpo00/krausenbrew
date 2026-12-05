import Link from "next/link";
import { TEXT, type StatusView } from "./messages";
import styles from "./recipe-editor.module.css";

type Props = { view: StatusView; localStoreFailed: boolean; onSignIn?: (opener: HTMLElement) => void };

export function SaveStatus({ view, localStoreFailed, onSignIn }: Props) {
  return (
    <>
      <div role="status" className={styles.status} data-testid="save-status">
        {view.text}
        {view.signIn && (
          <>
            {" "}
            {onSignIn ? (
              <button type="button" className={styles.signIn} onClick={(event) => onSignIn(event.currentTarget)}>
                {TEXT.signIn}
              </button>
            ) : (
              <Link href="/sign-in">{TEXT.signIn}</Link>
            )}
          </>
        )}
      </div>
      {localStoreFailed && (
        <p role="alert" className={styles.blocking}>
          {TEXT.noLocalStore}
        </p>
      )}
    </>
  );
}
