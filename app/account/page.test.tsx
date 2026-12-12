import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ client: true, user: null as { email: string } | null, method: "otp", provider: "email" }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  },
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () =>
    auth.client
      ? {
          auth: {
            getUser: async () => ({
              data: { user: auth.user && { ...auth.user, app_metadata: { provider: auth.provider } } },
            }),
            getClaims: async () => ({ data: { claims: { amr: [{ method: auth.method, timestamp: 1 }] } }, error: null }),
          },
        }
      : null,
}));

import AccountPage from "./page";

const render = async () => renderToStaticMarkup(await AccountPage());

describe("/account", () => {
  beforeEach(() => {
    auth.client = true;
    auth.user = { email: "brewer@example.com" };
    auth.method = "otp";
    auth.provider = "email";
  });

  it("sends a signed-out visitor to sign-in with a way back", async () => {
    auth.user = null;
    await expect(AccountPage()).rejects.toThrow("NEXT_REDIRECT /sign-in?next=/account");
  });

  it("redirects without Supabase configured", async () => {
    auth.client = false;
    await expect(AccountPage()).rejects.toThrow("NEXT_REDIRECT /sign-in?next=/account");
  });

  it("shows the email and Google for an oauth session, whatever app_metadata says", async () => {
    auth.method = "oauth";
    const html = await render();
    expect(html).toContain("brewer@example.com");
    expect(html).toContain("<dd>Google</dd>");
  });

  it("shows Email code for an otp session, even on an account created with Google", async () => {
    auth.provider = "google";
    const html = await render();
    expect(html).toContain("<dd>Email code</dd>");
    expect(html).not.toContain("Google");
  });

  it("offers both sign-outs, the download and the setup links", async () => {
    const html = await render();
    expect(html).toContain("<h1");
    for (const label of ["Sign out", "Sign out everywhere", "Download my data"]) {
      expect(html).toMatch(new RegExp(`<button [^>]*>${label}</button>`));
    }
    expect(html).toMatch(/<a [^>]*href="\/equipment"[^>]*>Equipment<\/a>/);
    expect(html).toMatch(/<a [^>]*href="\/water"[^>]*>Water<\/a>/);
  });
});
