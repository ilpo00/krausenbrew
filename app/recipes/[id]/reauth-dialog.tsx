"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { createClient } from "../../../lib/supabase/browser";
import { SignInMethods } from "../../sign-in/sign-in-methods";
import { TEXT } from "./messages";
import styles from "./recipe-editor.module.css";

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';

export function trapTarget<T extends object>(items: readonly T[], active: unknown, backwards: boolean): T | null {
  const usable = items.filter((item) => !("disabled" in item && item.disabled));
  const index = usable.findIndex((item) => item === active);
  const edge = backwards ? 0 : usable.length - 1;
  if (index !== -1 && index !== edge) return null;
  return usable.at(backwards ? -1 : 0) ?? null;
}

export function handleDialogKey<T extends { focus(): void }>(
  event: { key: string; shiftKey: boolean; preventDefault(): void },
  items: readonly T[],
  active: unknown,
  dismiss: () => void,
): void {
  if (event.key === "Escape") {
    event.preventDefault();
    dismiss();
  } else if (event.key === "Tab") {
    const target = trapTarget(items, active, event.shiftKey);
    if (!target) return;
    event.preventDefault();
    target.focus();
  }
}

export function createAccountCheck(ownerId: string, setOtherAccount: (other: boolean) => void) {
  const session = (userId: string | null) => {
    const other = userId !== null && userId !== ownerId;
    setOtherAccount(other);
    return other;
  };
  return {
    session,
    verified: (userId: string | null): "leave" | "restart" => (session(userId) ? "restart" : "leave"),
  };
}

type ViewProps = {
  ref?: Ref<HTMLDialogElement>;
  titleRef?: Ref<HTMLHeadingElement>;
  otherAccount: boolean;
  flush: () => Promise<void>;
  onVerified: (userId: string | null) => "leave" | "restart";
  onDismiss: () => void;
};

export function ReauthDialogView({ ref, titleRef, otherAccount, flush, onVerified, onDismiss }: ViewProps) {
  const titleId = useId();
  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
    handleDialogKey(event, items, document.activeElement, onDismiss);
  };
  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className={styles.dialog}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) onDismiss();
      }}
    >
      <h2 id={titleId} ref={titleRef} tabIndex={-1} className={styles.previewTitle}>
        {TEXT.reauthTitle}
      </h2>
      <p className={styles.dialogBody}>{TEXT.reauthSaved}</p>
      {otherAccount && (
        <p role="alert" className={`${styles.blocking} ${styles.dialogBody}`}>
          {TEXT.reauthOtherAccount}
        </p>
      )}
      <SignInMethods connected initialNotice={null} beforeGoogle={flush} onVerified={onVerified} />
      <p className={`${styles.help} ${styles.dialogBody}`}>{TEXT.reauthGoogle}</p>
      <button type="button" className={styles.secondary} onClick={onDismiss}>
        {TEXT.reauthClose}
      </button>
    </dialog>
  );
}

type Props = {
  ownerId: string;
  opener: HTMLElement | null;
  fallback: () => HTMLElement | null;
  flush: () => Promise<void>;
  onDismiss: () => void;
};

export function ReauthDialog({ ownerId, opener, fallback, flush, onDismiss }: Props) {
  const [otherAccount, setOtherAccount] = useState(false);
  const [returnTo] = useState(
    () => opener ?? (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)),
  );
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
    titleRef.current?.focus();
    return () => {
      if (returnTo?.isConnected && returnTo !== document.body) returnTo.focus();
      if (!returnTo || returnTo === document.body || document.activeElement !== returnTo) fallback()?.focus();
    };
  }, [returnTo, fallback]);

  useEffect(() => {
    const supabase = createClient();
    if (!supabase) return;
    const check = createAccountCheck(ownerId, setOtherAccount);
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      check.session(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, [ownerId]);

  return (
    <ReauthDialogView
      ref={dialogRef}
      titleRef={titleRef}
      otherAccount={otherAccount}
      flush={flush}
      onVerified={createAccountCheck(ownerId, setOtherAccount).verified}
      onDismiss={onDismiss}
    />
  );
}
