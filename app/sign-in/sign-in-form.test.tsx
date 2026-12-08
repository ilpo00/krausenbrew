import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { getSupabaseEnv } from "../../lib/supabase/env";
import { SignInForm } from "./sign-in-form";
import { MESSAGES, maskEmail, noticeForVerifyError } from "./messages";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

describe("not-connected state", () => {
  it("is what the page renders when the Supabase env vars are absent", () => {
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
