export const NEXT_COOKIE = "kb_next";

const FALLBACK = "/recipes";

export function safeNext(value: unknown): string {
  if (typeof value !== "string") return FALLBACK;
  if (!value.startsWith("/") || value.includes("//") || value.includes("\\") || value.includes(":")) return FALLBACK;
  if (/[\u0000- \u007f]/.test(value)) return FALLBACK;
  return value;
}

export function nextCookie(next: unknown, secure: boolean): string {
  const cookie = `${NEXT_COOKIE}=${encodeURIComponent(safeNext(next))}; Path=/auth/callback; Max-Age=600; SameSite=Lax`;
  return secure ? `${cookie}; Secure` : cookie;
}
