import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ client: true, user: { id: "user-1" } as { id: string } | null }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`NEXT_REDIRECT ${path}`);
  },
  useRouter: () => ({ push: () => {} }),
}));
vi.mock("../../../lib/supabase/server", () => ({
  createClient: async () => (auth.client ? { auth: { getUser: async () => ({ data: { user: auth.user } }) } } : null),
}));

import CreateRecipePage from "./page";

const render = async () => renderToStaticMarkup(await CreateRecipePage());
const FIELDS = ["creator-prompt", "creator-text", "creator-boil", "creator-family", "creator-rate"];
const control = (html: string, id: string) => html.match(new RegExp(`<(textarea|input|select)[^>]*id="${id}"[^>]*>`))?.[0] ?? "";

const switchOn = () => {
  vi.stubEnv("RECIPE_MODEL_FAKE", "1");
  vi.stubEnv("RECIPE_MODEL_PROVIDER", "fake");
  vi.stubEnv("RECIPE_MONTHLY_COST_CEILING_USD", "1");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("VERCEL_ENV", "");
};

beforeEach(() => {
  auth.client = true;
  auth.user = { id: "user-1" };
});

afterEach(() => vi.unstubAllEnvs());

describe("/recipes/create", () => {
  it("redirects to sign-in without a user or a Supabase client", async () => {
    auth.user = null;
    await expect(render()).rejects.toThrow("NEXT_REDIRECT /sign-in");
    auth.client = false;
    await expect(render()).rejects.toThrow("NEXT_REDIRECT /sign-in");
  });

  it("renders the form disabled with the not-switched-on message on load when no model is selected", async () => {
    vi.stubEnv("RECIPE_MODEL_PROVIDER", "");
    const html = await render();
    expect(html).toContain("The recipe creator is not switched on yet.");
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    for (const id of FIELDS) expect(control(html, id), id).toMatch(/ disabled=""/);
    expect(html).toMatch(/<button type="submit"[^>]*aria-disabled="true"[^>]*>Generate<\/button>/);
  });

  it("renders the form disabled on Vercel even with the fake flag", async () => {
    switchOn();
    vi.stubEnv("VERCEL", "1");
    const html = await render();
    expect(html).toContain("The recipe creator is not switched on yet.");
    expect(control(html, "creator-prompt")).toMatch(/ disabled=""/);
  });

  it("renders the form enabled with the defaults when a model is selected", async () => {
    switchOn();
    const html = await render();
    expect(html).toMatch(/<h1[^>]*>Create with a prompt<\/h1>/);
    expect(html).not.toContain("not switched on");
    expect(html).not.toContain('role="alert"');
    for (const id of FIELDS) expect(control(html, id), id).not.toContain("disabled");
    expect(control(html, "creator-prompt")).toMatch(/maxLength="1000"/);
    expect(control(html, "creator-boil")).toMatch(/value="60"/);
    expect(control(html, "creator-rate")).toMatch(/value="4"/);
    expect(html).toMatch(/<option value="pale-ipa" selected="">Pale ale and IPA<\/option>/);
    expect(html).toContain("Pasted links are kept as plain text; Krausenbrew never opens them.");
    expect(html).toContain("General guidance, not an engine result");
    expect(html).toMatch(/<button type="submit"[^>]*>Generate<\/button>/);
    expect(html).not.toContain("aria-disabled");
  });
});
