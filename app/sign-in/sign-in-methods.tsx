"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { emailSignInEnabled } from "../../lib/auth/email-sign-in";
import { nextCookie } from "../../lib/auth/next";
import { createClient } from "../../lib/supabase/browser";
import {
  MESSAGES,
  RESEND_WAIT_MS,
  maskEmail,
  noticeForSendError,
  noticeForVerifyError,
  type SignInNotice,
} from "./messages";
import styles from "./sign-in.module.css";

type Busy = "google" | "send" | "verify" | null;
type OAuthClient = {
  auth: {
    signInWithOAuth(credentials: { provider: "google"; options: { redirectTo: string } }): Promise<{ error: unknown }>;
  };
};

type OtpClient = { auth: { signInWithOtp(credentials: { email: string }): Promise<{ error: { code?: string } | null }> } };

type GoogleOptions = { next?: string; beforeRedirect?: () => Promise<void>; writeCookie?: (cookie: string) => void };

const writeDocumentCookie = (cookie: string) => {
  document.cookie = cookie;
};

export async function startGoogle(
  supabase: OAuthClient,
  origin: string,
  { next, beforeRedirect, writeCookie = writeDocumentCookie }: GoogleOptions = {},
) {
  await beforeRedirect?.();
  writeCookie(nextCookie(next, origin.startsWith("https:")));
  return supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${origin}/auth/callback` } });
}

export async function sendEmailCode(supabase: OtpClient, email: string): Promise<{ error: { code?: string } | null }> {
  if (!emailSignInEnabled()) return { error: { code: "otp_disabled" } };
  return supabase.auth.signInWithOtp({ email });
}

type Props = {
  connected: boolean;
  initialNotice: SignInNotice | null;
  beforeGoogle?: () => Promise<void>;
  next?: string;
  onVerified: (userId: string | null) => "leave" | "restart";
};

export function SignInMethods({ connected, initialNotice, beforeGoogle, next, onVerified }: Props) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [notice, setNotice] = useState<SignInNotice | null>(initialNotice);
  const [busy, setBusy] = useState<Busy>(null);
  const [now, setNow] = useState(0);
  const [sentAt, setSentAt] = useState(0);
  const stepChanged = useRef(false);
  const refocus = useRef<"email" | "code" | null>(null);
  const emailField = useRef<HTMLInputElement>(null);
  const codeField = useRef<HTMLInputElement>(null);
  const disabled = !connected || busy !== null;
  const waitLeft = Math.max(0, Math.ceil((sentAt + RESEND_WAIT_MS - now) / 1000));

  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted) setBusy(null);
    };
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  useEffect(() => {
    if (!stepChanged.current) {
      stepChanged.current = true;
      return;
    }
    (sentTo === null ? emailField : codeField).current?.focus();
  }, [sentTo]);

  useEffect(() => {
    if (refocus.current === null || busy !== null) return;
    (refocus.current === "email" ? emailField : codeField).current?.focus();
    refocus.current = null;
  }, [busy, notice]);

  useEffect(() => {
    if (sentTo === null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [sentTo]);

  async function google() {
    const supabase = createClient();
    if (!supabase) return;
    setBusy("google");
    setNotice(null);
    const { error } = await startGoogle(supabase, window.location.origin, { next, beforeRedirect: beforeGoogle });
    if (error) {
      setNotice("network");
      setBusy(null);
    }
  }

  async function sendCode(address: string, again: boolean) {
    const supabase = createClient();
    if (!supabase) return;
    setBusy("send");
    setNotice(null);
    const { error } = await sendEmailCode(supabase, address);
    setBusy(null);
    if (error) {
      setNotice(noticeForSendError(error));
      refocus.current = again ? "code" : "email";
      return;
    }
    const sent = Date.now();
    setSentAt(sent);
    setNow(sent);
    setSentTo(address);
    setCode("");
    if (again) {
      setNotice("resent");
      refocus.current = "code";
    }
  }

  async function onSendCode(event: FormEvent) {
    event.preventDefault();
    await sendCode(email.trim(), false);
  }

  async function onVerify(event: FormEvent) {
    event.preventDefault();
    const supabase = createClient();
    if (!supabase || !sentTo) return;
    setBusy("verify");
    setNotice(null);
    const { data, error } = await supabase.auth.verifyOtp({ email: sentTo, token: code, type: "email" });
    if (error) {
      setNotice(noticeForVerifyError(error, sentAt, Date.now()));
      setBusy(null);
      refocus.current = "code";
      return;
    }
    if (onVerified(data.user?.id ?? null) === "restart") {
      setSentTo(null);
      setCode("");
      setBusy(null);
    }
  }

  return (
    <>
      {notice === "resent" && (
        <p role="status" className={styles.sent}>
          {MESSAGES.resent}
        </p>
      )}
      {notice && notice !== "resent" && (
        <p role="alert" className={styles.error}>
          {MESSAGES[notice]}
        </p>
      )}
      {sentTo === null ? (
        <>
          <button type="button" className={styles.secondary} disabled={disabled} onClick={google}>
            {busy === "google" ? "Opening Google…" : "Continue with Google"}
          </button>
          {emailSignInEnabled() && (
            <>
              <p className={styles.or}>or</p>
              <form onSubmit={onSendCode} aria-busy={busy !== null}>
                <label className={styles.label} htmlFor="email">
                  Email
                </label>
                <input
                  id="email"
                  ref={emailField}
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
                  {busy === "send" ? "Sending…" : "Email me a code"}
                </button>
              </form>
            </>
          )}
        </>
      ) : (
        <form onSubmit={onVerify} aria-busy={busy !== null}>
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
            disabled={busy !== null}
            className={`${styles.field} ${styles.code}`}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
          />
          <button type="submit" className={styles.primary} disabled={busy !== null || code.length !== 6}>
            {busy === "verify" ? "Signing in…" : "Sign in"}
          </button>
          <p className={styles.links}>
            <span className={styles.didnt}>Didn&apos;t get it?</span>
            <button
              type="button"
              className={styles.link}
              disabled={busy !== null || waitLeft > 0}
              onClick={() => sendCode(sentTo, true)}
            >
              {waitLeft > 0 ? `Send a new code (${waitLeft} s)` : "Send a new code"}
            </button>
            <button
              type="button"
              className={styles.link}
              disabled={busy !== null}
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
    </>
  );
}
