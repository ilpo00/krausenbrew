"use client";

import { useEffect, useRef, type KeyboardEvent, type Ref, type RefObject } from "react";
import { openModal } from "../recipes/[id]/delete-dialog";
import { handleDialogKey } from "../recipes/[id]/reauth-dialog";
import { MESSAGES, deleteTitle } from "./messages";
import styles from "./library.module.css";

export type DeleteState = { busy: boolean; failure: "failed" | "stale" | null };

type ViewProps = DeleteState & {
  ref?: Ref<HTMLDialogElement>;
  cancelRef?: RefObject<HTMLButtonElement | null>;
  name: string;
  warning: string;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DeleteDialogView({ ref, cancelRef, name, warning, busy, failure, onCancel, onConfirm }: ViewProps) {
  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("button")];
    handleDialogKey(event, items, document.activeElement, onCancel);
  };
  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby="library-delete-title"
      aria-describedby="library-delete-warning"
      className={styles.dialog}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClose={(event) => {
        if (event.currentTarget.open) return;
        if (busy) event.currentTarget.showModal();
        else onCancel();
      }}
    >
      <h2 id="library-delete-title" className={`${styles.subtitle} ${styles.dialogTitle}`}>
        {deleteTitle(name)}
      </h2>
      <p id="library-delete-warning" className={styles.dialogBody}>
        {warning}
      </p>
      <p aria-live="polite" className={styles.dialogBody}>
        {busy ? MESSAGES.deleting : ""}
      </p>
      {failure && (
        <p role="alert" className={styles.notice}>
          {failure === "stale" ? MESSAGES.stale : MESSAGES.failed}
        </p>
      )}
      <div className={styles.dialogActions}>
        <button
          ref={cancelRef}
          type="button"
          className={styles.secondary}
          aria-disabled={busy ? true : undefined}
          onClick={onCancel}
        >
          {MESSAGES.cancel}
        </button>
        <button
          type="button"
          className={`${styles.secondary} ${styles.danger}`}
          aria-disabled={busy ? true : undefined}
          onClick={onConfirm}
        >
          {MESSAGES.delete}
        </button>
      </div>
    </dialog>
  );
}

export function DeleteDialog(props: Omit<ViewProps, "ref" | "cancelRef">) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => openModal(dialogRef.current, cancelRef.current), []);

  return <DeleteDialogView {...props} ref={dialogRef} cancelRef={cancelRef} />;
}
