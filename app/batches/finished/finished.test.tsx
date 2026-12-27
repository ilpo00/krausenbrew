import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EQUIPMENT, WATER, recipe } from "../../../lib/batch/fixture";
import type { RecentBatch } from "../../../lib/batch/repository";
import { buildBatchBody } from "../../../lib/batch/snapshot";
import { FinishedList } from "./finished-list";
import FinishedBatchesPage from "./page";

const state = vi.hoisted(() => ({ ui: undefined as string | undefined, batches: [] as RecentBatch[] }));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (state.ui === undefined ? undefined : { value: state.ui }) }) }));
vi.mock("../../../lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u" } } }) } }) }));
vi.mock("../../../lib/batch/repository", () => ({ listFinishedBatches: async () => state.batches }));
vi.mock("./finished.module.css", () => ({ default: new Proxy({}, { get: (_, key) => `v1-${String(key)}` }) }));

vi.mock("next/link", () => ({ default: ({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) => <a href={href} className={className}>{children}</a> }));

function finished(id: string, brewDate: string | null, name: string): RecentBatch {
  const body = buildBatchBody({ recipeId: "r1", recipe: { ...recipe(), name }, equipment: EQUIPMENT, waterProfiles: WATER })!;
  return { id, brewDate, body: { ...body, status: "done" }, latestGravity: null };
}

const render = (batches: RecentBatch[] | null) => renderToStaticMarkup(<FinishedList batches={batches} />).replaceAll("&#x27;", "'");

describe("FinishedList", () => {
  it("keeps the v1 render with the cookie unset or 1", async () => {
    state.batches = [finished("b1", "2026-12-04", "Pale ale")];
    const list =
      '<h1 class="v1-title">Finished batches</h1><ul class="v1-list"><li class="v1-item"><h2 class="v1-name">Pale ale</h2>' +
      '<dl class="v1-strip"><div><dt>Brew date</dt><dd><time dateTime="2026-12-04">4 Dec 2026</time></dd></div><div><dt>Status</dt><dd>Finished</dd></div></dl>' +
      '<a href="/batches/b1" class="v1-link">Batch log</a></li></ul>' +
      '<a href="/batches/archived" class="v1-link">Archived batches</a><a href="/" class="v1-link">Back to the dashboard</a>';
    expect(render(state.batches)).toBe(list);
    for (const ui of [undefined, "1"]) {
      state.ui = ui;
      expect(renderToStaticMarkup(await FinishedBatchesPage())).toBe(`<main class="v1-page">${list}</main>`);
    }
  });

  it("lists each batch with name, brew date, Finished status and a Batch log link", () => {
    const html = render([finished("b1", "2026-12-04", "Pale ale"), finished("b2", null, "Old stout")]);
    expect(html).toMatch(/<h1[^>]*>Finished batches<\/h1>/);
    const items = html.split("<li").slice(1);
    expect(items).toHaveLength(2);
    expect(items[0]).toContain(">Pale ale</h2>");
    expect(items[0]).toContain('<time dateTime="2026-12-04">4 Dec 2026</time>');
    expect(items[0]).toContain("<dt>Status</dt><dd>Finished</dd>");
    expect(items[0]).toMatch(/<a href="\/batches\/b1"[^>]*>Batch log<\/a>/);
    expect(items[1]).toContain(">Old stout</h2>");
    expect(items[1]).toContain("<dd>No brew date</dd>");
    expect(items[1]).toMatch(/<a href="\/batches\/b2"[^>]*>Batch log<\/a>/);
    expect(html).not.toContain('role="alert"');
  });

  it("says there are none for an empty list", () => {
    const html = render([]);
    expect(html).toContain("No finished batches yet.");
    expect(html).not.toContain("<li");
    expect(html).not.toContain('role="alert"');
  });

  it("shows one alert when the loader returns null", () => {
    const html = render(null);
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toContain("Couldn't load your finished batches.");
    expect(html).not.toContain("No finished batches yet.");
  });

  it.each([
    ["a list", () => [finished("b1", "2026-12-04", "Pale ale")]],
    ["an empty list", () => []],
    ["a failed load", () => null],
  ])("links to the archived list for %s", (_name, batches) => {
    expect(render(batches())).toMatch(/<a href="\/batches\/archived"[^>]*>Archived batches<\/a>/);
  });
});
