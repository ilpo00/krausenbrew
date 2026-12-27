import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EQUIPMENT, WATER, recipe } from "../../../lib/batch/fixture";
import type { RecentBatch } from "../../../lib/batch/repository";
import { buildBatchBody } from "../../../lib/batch/snapshot";
import FinishedBatchesPage from "./page";

const state = vi.hoisted(() => ({ ui: undefined as string | undefined, user: true, batches: [] as RecentBatch[] | null, loads: 0 }));

vi.mock("next/link", () => ({ default: ({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) => <a href={href} className={className}>{children}</a> }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (state.ui === undefined ? undefined : { value: state.ui }) }) }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect ${path}`);
  },
}));
vi.mock("../../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: state.user ? { id: "u" } : null } }) } }),
}));
vi.mock("../../../lib/batch/repository", () => ({
  listFinishedBatches: async () => {
    state.loads += 1;
    return state.batches;
  },
}));
vi.mock("../../v2-page.module.css", () => ({ default: { page: "v2-page" } }));
vi.mock("./finished-v2.module.css", () => ({ default: new Proxy({}, { get: (_, key) => `finished-v2-${String(key)}` }) }));

function finished(id: string, brewDate: string | null, name: string): RecentBatch {
  const body = buildBatchBody({ recipeId: "r1", recipe: { ...recipe(), name }, equipment: EQUIPMENT, waterProfiles: WATER })!;
  return { id, brewDate, body: { ...body, status: "done" }, latestGravity: null };
}

const page = async (batches: RecentBatch[] | null, ui: string | undefined = "2") => {
  state.ui = ui;
  state.user = true;
  state.batches = batches;
  return renderToStaticMarkup(await FinishedBatchesPage()).replaceAll("&#x27;", "'");
};

describe("finished batches page, new look", () => {
  it("renders the v2 shell with the cookie set to 2", async () => {
    const html = await page([finished("b1", "2026-12-04", "Pale ale")]);
    expect(html).toMatch(/^<main><div class="v2-page finished-v2-page"><h1 class="finished-v2-title">Finished batches<\/h1><ul class="finished-v2-list">/);
    expect(html).toContain('href="/batches/b1"');
    expect(html).toContain('href="/batches/archived"');
    expect(html).toContain('href="/"');
  });

  it("lists each batch in v2 with name, brew date, status and a Batch log link", async () => {
    const html = await page([finished("b1", "2026-12-04", "Pale ale"), finished("b2", null, "Old stout")]);
    const items = html.split("<li").slice(1);
    expect(items).toHaveLength(2);
    expect(items[0]).toContain('class="finished-v2-item"');
    const order = [
      ">Pale ale</h2>",
      '<dt>Brew date</dt><dd><time dateTime="2026-12-04">4 Dec 2026</time></dd>',
      "<dt>Status</dt><dd>Finished</dd>",
      '<a href="/batches/b1" class="finished-v2-link">Batch log</a>',
    ].map((part) => items[0].indexOf(part));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(items[1]).toContain(">Old stout</h2>");
    expect(items[1]).toContain("<dd>No brew date</dd>");
    expect(items[1]).toContain('<a href="/batches/b2" class="finished-v2-link">Batch log</a>');
  });

  it("shows the empty state in v2", async () => {
    const html = await page([]);
    expect(html).toContain('<p class="finished-v2-notice">No finished batches yet. Open a batch and choose Mark as finished.</p>');
    expect(html).not.toContain("<li");
    expect(html).not.toContain('role="alert"');
  });

  it("shows one alert in v2 when the loader returns null", async () => {
    const html = await page(null);
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toContain('<p role="alert" class="finished-v2-notice">Couldn\'t load your finished batches. Reload the page to try again.</p>');
    expect(html).not.toContain("No finished batches yet.");
  });

  it("links to the archived list and the dashboard in v2", async () => {
    const html = await page([]);
    expect(html).toContain('<a href="/batches/archived" class="finished-v2-link">Archived batches</a>');
    expect(html).toContain('<a href="/" class="finished-v2-link">Back to the dashboard</a>');
  });

  it("redirects to sign-in for either look", async () => {
    for (const ui of ["1", "2"]) {
      state.ui = ui;
      state.user = false;
      state.loads = 0;
      await expect(FinishedBatchesPage()).rejects.toThrow("redirect /sign-in");
      expect(state.loads).toBe(0);
    }
  });
});
