import Link from "next/link";
import { TEXT, type StatusView } from "./messages";
import styles from "./recipe-editor.module.css";

export function SaveStatus({ view, localStoreFailed }: { view: StatusView; localStoreFailed: boolean }) {
  return (
    <>
      <div role="status" className={styles.status} data-testid="save-status">
        {view.text}
        {view.signIn && (
          <>
            {" "}
            <Link href="/sign-in">{TEXT.signIn}</Link>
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
