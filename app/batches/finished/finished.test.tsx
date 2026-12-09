import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EQUIPMENT, WATER, recipe } from "../../../lib/batch/fixture";
import type { RecentBatch } from "../../../lib/batch/repository";
import { buildBatchBody } from "../../../lib/batch/snapshot";
import { FinishedList } from "./finished-list";

vi.mock("next/link", () => ({ default: ({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) => <a href={href} className={className}>{children}</a> }));

function finished(id: string, brewDate: string | null, name: string): RecentBatch {
  const body = buildBatchBody({ recipeId: "r1", recipe: { ...recipe(), name }, equipment: EQUIPMENT, waterProfiles: WATER })!;
  return { id, brewDate, body: { ...body, status: "done" }, latestGravity: null };
}

const render = (batches: RecentBatch[] | null) => renderToStaticMarkup(<FinishedList batches={batches} />).replaceAll("&#x27;", "'");

describe("FinishedList", () => {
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
