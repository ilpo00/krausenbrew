import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ client: true, user: null as { id: string; email: string; user_metadata?: Record<string, unknown> } | null, method: "otp", provider: "email" }));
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
    auth.user = { id: "u1", email: "brewer@example.com" };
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

  it("ends with a Delete account section after Download my data, with no dialog yet", async () => {
    const html = await render();
    expect(html).toMatch(/<h2[^>]*>Delete account<\/h2><div><button [^>]*>Delete account<\/button><\/div><\/main>$/);
    expect(html.indexOf(">Download my data</button>")).toBeLessThan(html.indexOf(">Delete account</button>"));
    expect(html).not.toContain("<dialog");
  });

  it.each([
    ["the stored name", { display_name: "  Ada  " }, "Ada"],
    ["nothing without a stored name", undefined, ""],
    ["nothing for the Google name keys", { name: "Ada Lovelace", full_name: "Ada Lovelace" }, ""],
  ])("prefills the Display name field with %s", async (_label, metadata, value) => {
    auth.user = { id: "u1", email: "brewer@example.com", user_metadata: metadata };
    const html = await render();
    expect(html).toMatch(new RegExp(`<input id="display-name"[^>]*maxLength="40"[^>]*value="${value}"`, "i"));
  });
});
