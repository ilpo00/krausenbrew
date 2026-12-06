"use client";

import { useEffect, useRef, type KeyboardEvent, type Ref, type RefObject } from "react";
import type { DeleteState } from "./delete-flow";
import { TEXT } from "./messages";
import { handleDialogKey } from "./reauth-dialog";
import styles from "./recipe-editor.module.css";

export const DELETE_BUTTON_ID = "delete-recipe";

export function DeleteRecipeButton({ readOnly, onOpen }: { readOnly: boolean; onOpen: () => void }) {
  return (
    <div className={styles.deleteArea}>
      <button
        id={DELETE_BUTTON_ID}
        type="button"
        className={styles.secondary}
        aria-disabled={readOnly ? true : undefined}
        aria-describedby={readOnly ? "delete-reason" : undefined}
        onClick={() => {
          if (!readOnly) onOpen();
        }}
      >
        {TEXT.deleteRecipe}
      </button>
      {readOnly && (
        <p id="delete-reason" className={styles.help}>
          {TEXT.deleteReadOnly}
        </p>
      )}
    </div>
  );
}

type ViewProps = {
  ref?: Ref<HTMLDialogElement>;
  cancelRef?: RefObject<HTMLButtonElement | null>;
  name: string;
  state: DeleteState;
  onCancel: () => void;
  onConfirm: () => void;
  onRecount: () => void;
};

export function DeleteDialogView({ ref, cancelRef, name, state, onCancel, onConfirm, onRecount }: ViewProps) {
  const busy = state.step === "deleting";
  const countFailed = state.batches === "failed";
  const failure = countFailed ? TEXT.deleteCountFailed : state.step === "failed" ? TEXT.deleteFailed : null;
  const progress = busy
    ? TEXT.deleting
    : Array.isArray(state.batches)
      ? TEXT.deleteCount(state.batches.length)
      : state.batches === "loading"
        ? TEXT.deleteCounting
        : "";
  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("button")];
    handleDialogKey(event, items, document.activeElement, onCancel);
  };
  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-title"
      aria-describedby="delete-warning"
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
      <h2 id="delete-title" className={`${styles.previewTitle} ${styles.dialogTitle}`}>
        {TEXT.deleteTitle(name)}
      </h2>
      <p id="delete-warning" className={styles.dialogBody}>
        {TEXT.deleteBatches}
      </p>
      <p aria-live="polite" className={styles.dialogBody}>
        {progress}
      </p>
      {failure && (
        <p role="alert" className={`${styles.blocking} ${styles.dialogBody}`}>
          {failure}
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
          {TEXT.deleteCancel}
        </button>
        <button
          type="button"
          className={countFailed ? styles.secondary : `${styles.secondary} ${styles.danger}`}
          aria-disabled={busy || state.batches === "loading" ? true : undefined}
          onClick={() => {
            if (!countFailed) return onConfirm();
            cancelRef?.current?.focus();
            onRecount();
          }}
        >
          {countFailed || state.step === "failed" ? TEXT.deleteRetry : TEXT.deleteConfirm}
        </button>
      </div>
    </dialog>
  );
}

export function openModal(dialog: Pick<HTMLDialogElement, "open" | "showModal"> | null, cancel: Pick<HTMLElement, "focus"> | null): void {
  if (dialog && !dialog.open) dialog.showModal();
  cancel?.focus();
}

export function DeleteDialog(props: Omit<ViewProps, "ref" | "cancelRef">) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => openModal(dialogRef.current, cancelRef.current), []);

  return <DeleteDialogView {...props} ref={dialogRef} cancelRef={cancelRef} />;
}
