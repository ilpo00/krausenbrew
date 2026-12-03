export const MESSAGES = {
  wrong: "That code didn't match. Check the latest email.",
  expired: "That code has expired.",
  closed: "Krausenbrew isn't open for new accounts yet.",
  network: "Couldn't reach sign-in. Try again.",
  rateLimited: "Wait a minute, then ask for a new code.",
  cancelled: "Google sign-in was cancelled. You can try again.",
  resent: "We sent a new code.",
} as const;

export type SignInNotice = keyof typeof MESSAGES;

export const CODE_EXPIRY_MS = 600_000;
export const RESEND_WAIT_MS = 30_000;

export function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 1)}•••@${domain}`;
}

export function noticeForVerifyError(error: { code?: string }, sentAt: number, now: number): SignInNotice {
  if (error.code === "signup_disabled") return "closed";
  if (error.code === "otp_expired" || error.code === "validation_failed") {
    return now - sentAt >= CODE_EXPIRY_MS ? "expired" : "wrong";
  }
  return "network";
}

export function noticeForSendError(error: { code?: string }): SignInNotice {
  if (error.code === "signup_disabled" || error.code === "otp_disabled") return "closed";
  if (error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") return "rateLimited";
  return "network";
}
