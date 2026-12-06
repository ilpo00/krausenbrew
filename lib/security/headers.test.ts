import { describe, expect, it } from "vitest";
import { securityHeaders } from "./headers";

function get(headers: { key: string; value: string }[], key: string) {
  return headers.find((h) => h.key === key)?.value;
}

function directives(csp: string) {
  return csp.split("; ");
}

describe("securityHeaders", () => {
  const headers = securityHeaders(undefined);

  it("sets the four headers", () => {
    expect(headers.map((h) => h.key)).toEqual([
      "Content-Security-Policy",
      "X-Content-Type-Options",
      "Referrer-Policy",
      "Permissions-Policy",
    ]);
    expect(get(headers, "X-Content-Type-Options")).toBe("nosniff");
    expect(get(headers, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(get(headers, "Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=(), payment=()");
  });

  it("sets every CSP directive", () => {
    expect(directives(get(headers, "Content-Security-Policy")!)).toEqual([
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ]);
  });

  it("adds the Supabase origin without the path", () => {
    const csp = get(securityHeaders("https://abc.supabase.co/rest/v1"), "Content-Security-Policy")!;
    expect(directives(csp)).toContain("connect-src 'self' https://abc.supabase.co");
    expect(csp).not.toContain("/rest/v1");
  });

  it.each([undefined, "", "not a url"])("leaves the origin out for %j", (value) => {
    const csp = get(securityHeaders(value), "Content-Security-Policy")!;
    expect(directives(csp)).toContain("connect-src 'self'");
  });

  it("never allows unsafe-eval or wake-lock blocking", () => {
    for (const value of [undefined, "https://abc.supabase.co"]) {
      const all = securityHeaders(value);
      expect(JSON.stringify(all)).not.toContain("unsafe-eval");
      expect(get(all, "Permissions-Policy")).not.toContain("screen-wake-lock");
    }
  });
});
