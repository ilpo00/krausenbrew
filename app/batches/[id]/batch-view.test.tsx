import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EQUIPMENT, WATER, recipe } from "../../../lib/batch/fixture";
import { buildBatchBody } from "../../../lib/batch/snapshot";
import type { Reading } from "../../../lib/batch/reading";
import type { DocStatus } from "../../../lib/outbox/types";
import { BatchView, type Actions, type ReadingEntry } from "./batch-view";
import { rowNote } from "./messages";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const NOOP: Actions = { setBrewDate: () => undefined, stageNotes: () => undefined, flushNotes: () => undefined, addReading: async () => true, dismiss: () => undefined };
const SYNCED: DocStatus = { status: "synced", reason: null, localStoreFailed: false };
const body = () => buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER })!;
const entry = (reading: Reading, status: DocStatus = SYNCED): ReadingEntry => ({ reading, status });
const render = (recipeId: string | null, readings: ReadingEntry[] = []) =>
  renderToStaticMarkup(<BatchView body={body()} batchId="b1" recipeId={recipeId} readings={readings} actions={NOOP} />);

describe("BatchView", () => {
  it("links back to the recipe while it exists", () => {
    expect(render("r1")).toContain('href="/recipes/r1"');
  });

  it("links once to the brew day checklist", () => {
    const html = render("r1");
    expect(html.match(/href="\/batches\/b1\/brew-day"/g)).toHaveLength(1);
    expect(html).toContain("Brew day checklist");
  });

  it("links once to the shopping list", () => {
    const html = render("r1");
    expect(html.match(/href="\/batches\/b1\/shopping-list"/g)).toHaveLength(1);
    expect(html).toContain("Shopping list");
  });

  it("says the recipe was deleted and still shows the batch when there is no recipe", () => {
    const html = render(null);
    expect(html).toContain("This recipe was deleted");
    expect(html).not.toContain("/recipes/");
    expect(html).toContain("Calculated and measured");
    expect(html).toContain('id="brew-date"');
  });

  it("shows the frozen numbers beside the latest measured OG and FG", () => {
    const { numbers } = body().calc_snapshot;
    const html = render("r1", [
      entry({ id: "a", role: "og", gravitySg: 1.05, measuredAt: "2026-12-01T10:00:00Z" }),
      entry({ id: "b", role: "og", gravitySg: 1.052, measuredAt: "2026-12-02T10:00:00Z" }),
    ]);
    expect(html).toContain(`${numbers.og.toFixed(3)}\u00a0SG`);
    expect(html).toContain(`${numbers.fg.toFixed(3)}\u00a0SG`);
    expect(html).toContain("1.052\u00a0SG");
    expect(html).toContain("Not measured yet");
    expect(html).toContain("1.050\u00a0SG");
    expect(html).toContain(`${numbers.ibu.toFixed(1)}\u00a0IBU`);
    expect(html).toContain(`${numbers.ebc.toFixed(1)}\u00a0EBC`);
  });

  it("compares nothing: no difference, score or parity wording", () => {
    const html = render("r1", [entry({ id: "a", role: "og", gravitySg: 1.05, measuredAt: "2026-12-01T10:00:00Z" })]);
    expect(html).not.toMatch(/differen|parity|score|variance|accura|deviat/i);
  });

  it("keeps a rejected reading out of Measured, says why in plain words and labels FG as an estimate", () => {
    const html = render("r1", [
      entry({ id: "a", role: "og", gravitySg: 1.052, measuredAt: "2026-12-02T10:00:00Z" }, { status: "rejected", reason: "invalid_row", localStoreFailed: false }),
    ]);
    expect(html).toContain("Not measured yet");
    expect(html).not.toMatch(/<td>1\.052/);
    expect(html).toContain("The server didn&#x27;t accept this reading. Dismiss it and add it again.");
    expect(html).not.toContain("invalid_row");
    expect(html).toContain("Final gravity (estimate)");
  });

  it("marks a reading that is only on this computer and offers to dismiss a rejected one", () => {
    const reading: Reading = { id: "a", role: "fg", gravitySg: 1.01, measuredAt: "2026-12-05T10:00:00Z" };
    expect(render("r1", [entry(reading, { status: "local-only", reason: null, localStoreFailed: false })])).toContain("Saved on this computer");
    const rejected = render("r1", [entry(reading, { status: "rejected", reason: "new row violates check", localStoreFailed: false })]);
    expect(rejected).toContain("Dismiss rejected FG reading 1.010");
    expect(rowNote(SYNCED)).toBeNull();
  });
});
