import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getSupabaseEnv } from "../../lib/supabase/env";
import { SignInForm } from "./sign-in-form";
import { MESSAGES, maskEmail, noticeForVerifyError } from "./messages";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const render = (connected: boolean) =>
  renderToStaticMarkup(<SignInForm connected={connected} initialNotice={null} next="/recipes" />);

afterEach(() => vi.unstubAllEnvs());

describe("email sign-in switch", () => {
  it("offers only Google unless NEXT_PUBLIC_EMAIL_SIGN_IN is 1", () => {
    for (const value of [undefined, "", "0", "true"]) {
      vi.stubEnv("NEXT_PUBLIC_EMAIL_SIGN_IN", value);
      const html = render(true);
      expect(html).toContain(">Continue with Google</button>");
      expect(html).not.toContain("<input");
      expect(html).not.toContain("Email me a code");
      expect(html).not.toContain(">or</p>");
    }
  });

  it("offers Google and email codes when NEXT_PUBLIC_EMAIL_SIGN_IN is 1", () => {
    vi.stubEnv("NEXT_PUBLIC_EMAIL_SIGN_IN", "1");
    const html = render(true);
    expect(html).toContain(">Continue with Google</button>");
    expect(html).toMatch(/<input id="email"/);
    expect(html).toContain(">Email me a code</button>");
    expect(html).toContain(">or</p>");
  });
});

describe("not-connected state", () => {
  it("is what the page renders when the Supabase env vars are absent", () => {
    vi.stubEnv("NEXT_PUBLIC_EMAIL_SIGN_IN", "1");
    expect(getSupabaseEnv()).toBeNull();
    const html = renderToStaticMarkup(<SignInForm connected={getSupabaseEnv() !== null} initialNotice={null} next="/recipes" />);
    expect(html.replaceAll("&#x27;", "'")).toContain("Sign-in isn't set up on this site yet.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Continue with Google<\/button>/);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Email me a code<\/button>/);
  });

  it("has no Apple element and no exclamation marks", () => {
    const html = renderToStaticMarkup(<SignInForm connected={false} initialNotice="network" next="/recipes" />);
    expect(html).not.toMatch(/apple/i);
    expect(Object.values(MESSAGES).join("")).not.toContain("!");
  });
});

describe("messages", () => {
  it("masks the email", () => {
    expect(maskEmail("ilmari@gmail.com")).toBe("i•••@gmail.com");
  });

  it("tells a wrong code from an expired one by age", () => {
    expect(noticeForVerifyError({ code: "otp_expired" }, 0, 60_000)).toBe("wrong");
    expect(noticeForVerifyError({ code: "otp_expired" }, 0, 600_000)).toBe("expired");
    expect(noticeForVerifyError({ code: "signup_disabled" }, 0, 0)).toBe("closed");
    expect(noticeForVerifyError({}, 0, 0)).toBe("network");
  });
});
