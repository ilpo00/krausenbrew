"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { REQUEST_TIMEOUT_MS } from "../../lib/outbox/outbox";
import { deleteDraftStore } from "../../lib/outbox/store";
import { createClient } from "../../lib/supabase/browser";
import { openModal } from "../recipes/[id]/delete-dialog";
import { handleDialogKey } from "../recipes/[id]/reauth-dialog";
import styles from "./account.module.css";

const CONFIRM_WORD = "delete";

export function DeleteAccount({ userId }: { userId: string }) {
  const router = useRouter();
  const opener = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const running = useRef(false);
  const wasOpen = useRef(false);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [step, setStep] = useState<"idle" | "deleting" | "failed">("idle");
  const busy = step === "deleting";
  const blocked = busy || typed !== CONFIRM_WORD;

  useEffect(() => {
    if (open) openModal(dialog.current, cancelButton.current);
    else if (wasOpen.current) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);

  function cancel() {
    if (running.current) return;
    setOpen(false);
    setTyped("");
    setStep("idle");
  }

  async function confirm() {
    if (running.current || typed !== CONFIRM_WORD) return;
    running.current = true;
    setStep("deleting");
    const supabase = createClient();
    let deleted = false;
    try {
      const { error } = await supabase!.rpc("delete_account").abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
      deleted = !error;
    } catch {
      deleted = false;
    }
    if (!deleted) {
      running.current = false;
      setStep("failed");
      return;
    }
    await deleteDraftStore(userId).catch(() => undefined);
    await supabase!.auth.signOut({ scope: "local" }).catch(() => undefined);
    router.push("/");
    router.refresh();
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>("input, button")];
    handleDialogKey(event, items, document.activeElement, cancel);
  };

  return (
    <div>
      <button ref={opener} type="button" className={styles.button} onClick={() => setOpen(true)}>
        Delete account
      </button>
      {open && (
        <dialog
          ref={dialog}
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-account-title"
          aria-describedby="delete-account-warning"
          className={styles.dialog}
          onKeyDown={onKeyDown}
          onCancel={(event) => {
            event.preventDefault();
            cancel();
          }}
          onClose={(event) => {
            if (event.currentTarget.open) return;
            if (running.current) event.currentTarget.showModal();
            else cancel();
          }}
        >
          <h2 id="delete-account-title" className={styles.dialogTitle}>
            Delete your account?
          </h2>
          <p id="delete-account-warning">
            Your account, your sign-in and everything in it are removed: recipes, batches, readings, taps, equipment
            profiles, water profiles, and your own ingredients and styles. This cannot be undone.
          </p>
          <p>To keep a copy, cancel and use Download my data first.</p>
          <label id="delete-account-instruction" htmlFor="delete-account-word" className={styles.label}>
            Type <strong>{CONFIRM_WORD}</strong> to confirm
          </label>
          <input
            id="delete-account-word"
            className={`${styles.input} ${styles.wide}`}
            value={typed}
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(event) => setTyped(event.target.value)}
          />
          {step === "failed" && (
            <p role="alert" className={styles.alert}>
              Couldn&apos;t delete your account. Try again.
            </p>
          )}
          <div className={styles.dialogActions}>
            <button
              ref={cancelButton}
              type="button"
              className={styles.button}
              aria-disabled={busy ? true : undefined}
              onClick={cancel}
            >
              Cancel
            </button>
            <button
              type="button"
              className={`${styles.button} ${styles.danger}`}
              aria-disabled={blocked ? true : undefined}
              aria-describedby="delete-account-instruction"
              onClick={confirm}
            >
              {busy ? "Deleting…" : "Delete my account"}
            </button>
          </div>
        </dialog>
      )}
    </div>
  );
}
