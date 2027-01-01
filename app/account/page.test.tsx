import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ client: true, user: null as { id: string; email: string; user_metadata?: Record<string, unknown> } | null, method: "otp", provider: "email", ui: undefined as string | undefined }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (name === "ui" && auth.ui !== undefined ? { value: auth.ui } : undefined) }),
}));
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
          from: () => ({ select: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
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
    auth.ui = undefined;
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

  it.each([
    ["unchecked with no cookie", undefined, false],
    ["checked with ui=2", "2", true],
  ])("has one New look checkbox, %s", async (_label, ui, checked) => {
    auth.ui = ui;
    const html = await render();
    const boxes = html.match(/<input type="checkbox"[^>]*>/g);
    expect(boxes).toHaveLength(1);
    expect(boxes![0].includes("checked")).toBe(checked);
  });

  it("keeps the New look checkbox directly after Appearance in the old view", async () => {
    const html = await render();
    expect(html).toMatch(/<\/fieldset><label[^>]*><input type="checkbox"[^>]*\/>New look<\/label>/);
  });

  it("shows New look at rest, before the Details summary, with the new look", async () => {
    auth.ui = "2";
    const html = await render();
    expect(html.indexOf("New look")).toBeGreaterThan(html.indexOf(">Download my data</button>"));
    expect(html.indexOf("New look")).toBeLessThan(html.indexOf("<summary>Details</summary>"));
  });

  it("has New look once on the page and in no disclosure with the new look", async () => {
    auth.ui = "2";
    const html = await render();
    expect(html.match(/New look/g)).toHaveLength(1);
    for (const [disclosure] of html.matchAll(/<details[\s\S]*?<\/details>/g)) {
      expect(disclosure).not.toContain("New look");
      expect(disclosure).not.toContain('type="checkbox"');
    }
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

  it("keeps the old view, with no disclosure, without the ui cookie", async () => {
    const html = await render();
    expect(html).toMatch(/^<main[^>]*><h1/);
    expect(html).not.toContain("<details");
  });

  it("shows the essentials at rest and the rest in a closed Details with the new look", async () => {
    auth.ui = "2";
    const html = await render();
    expect(html).toMatch(/^<main><div[^>]*><h1/);
    const parts = html.match(/^(.*)(<details[^>]*>)(.*)<\/details>(.*)$/);
    expect(parts).not.toBeNull();
    const [, before, opening, inside, after] = parts!;

    const atRest = ["brewer@example.com", 'id="display-name"', ">Sign out</button>", ">Download my data</button>", "New look</label>"].map((text) => before.indexOf(text));
    expect(atRest).not.toContain(-1);
    expect(atRest).toEqual([...atRest].sort((a, b) => a - b));

    expect(opening).not.toMatch(/ open\b/);
    expect(inside).toMatch(/^<summary>Details<\/summary>/);
    expect(inside).toContain("<dt>Signed in with</dt><dd>Email code</dd>");
    expect(inside).toContain(">Sign out everywhere</button>");
    expect(inside).toMatch(/href="\/equipment"[^>]*>Equipment<\/a>/);
    expect(inside).toMatch(/href="\/water"[^>]*>Water<\/a>/);
    expect(inside).toMatch(/Appearance<\/legend>.*<\/fieldset>$/);
    expect(before).not.toContain("Sign out everywhere");

    expect(after).toMatch(/^<h2[^>]*>Delete account<\/h2><div><button [^>]*>Delete account<\/button><\/div><\/div><\/main>$/);
    expect(html).not.toContain("<dialog");
  });
});

describe("/account RAPT Pill", () => {
  it("offers to connect when there is no link", async () => {
    auth.client = true;
    auth.user = { id: "u1", email: "brewer@example.com" };
    expect(await render()).toContain("Connect RAPT Pill");
  });
});
