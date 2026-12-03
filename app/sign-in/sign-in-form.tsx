"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { createClient } from "../../lib/supabase/browser";
import { MESSAGES, maskEmail, noticeForSendError, noticeForVerifyError, type SignInNotice } from "./messages";
import styles from "./sign-in.module.css";

type Props = { connected: boolean; initialNotice: SignInNotice | null };

export function SignInForm({ connected, initialNotice }: Props) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [notice, setNotice] = useState<SignInNotice | null>(initialNotice);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const sentAt = useRef(0);
  const codeField = useRef<HTMLInputElement>(null);
  const disabled = !connected || busy;

  async function google() {
    const supabase = createClient();
    if (!supabase) return;
    setBusy(true);
    setNotice(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) {
      setNotice("network");
      setBusy(false);
    }
  }

  async function sendCode(address: string) {
    const supabase = createClient();
    if (!supabase) return;
    setBusy(true);
    setNotice(null);
    const { error } = await supabase.auth.signInWithOtp({ email: address });
    setBusy(false);
    if (error) {
      setNotice(noticeForSendError(error));
      return;
    }
    sentAt.current = Date.now();
    setSentTo(address);
    setCode("");
  }

  async function onSendCode(event: FormEvent) {
    event.preventDefault();
    await sendCode(email.trim());
  }

  async function onVerify(event: FormEvent) {
    event.preventDefault();
    const supabase = createClient();
    if (!supabase || !sentTo) return;
    setBusy(true);
    setNotice(null);
    const { error } = await supabase.auth.verifyOtp({ email: sentTo, token: code, type: "email" });
    if (error) {
      setNotice(noticeForVerifyError(error, sentAt.current, Date.now()));
      setBusy(false);
      setTimeout(() => codeField.current?.focus());
      return;
    }
    router.push("/recipes");
    router.refresh();
  }

  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className={styles.title}>Krausenbrew</h1>
        {!connected && (
          <p role="status" className={styles.notice}>
            Sign-in is not connected in this environment.
          </p>
        )}
        {notice && (
          <p role="alert" className={styles.error}>
            {MESSAGES[notice]}
          </p>
        )}
        {sentTo === null ? (
          <>
            <button type="button" className={styles.secondary} disabled={disabled} onClick={google}>
              Continue with Google
            </button>
            <p className={styles.or}>or</p>
            <form onSubmit={onSendCode}>
              <label className={styles.label} htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
                disabled={disabled}
                className={styles.field}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <button type="submit" className={styles.primary} disabled={disabled}>
                Email me a code
              </button>
            </form>
          </>
        ) : (
          <form onSubmit={onVerify}>
            <p className={styles.sent}>
              We sent a 6-digit code to <strong>{maskEmail(sentTo)}</strong>.
            </p>
            <label className={styles.label} htmlFor="code">
              6-digit code
            </label>
            <input
              id="code"
              ref={codeField}
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              pattern="[0-9]{6}"
              required
              disabled={busy}
              className={`${styles.field} ${styles.code}`}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
            />
            <button type="submit" className={styles.primary} disabled={busy || code.length !== 6}>
              Sign in
            </button>
            <p className={styles.links}>
              <button type="button" className={styles.link} disabled={busy} onClick={() => sendCode(sentTo)}>
                Send a new code
              </button>
              <button
                type="button"
                className={styles.link}
                disabled={busy}
                onClick={() => {
                  setSentTo(null);
                  setNotice(null);
                }}
              >
                Use another email
              </button>
            </p>
          </form>
        )}
      </div>
    </main>
  );
}
