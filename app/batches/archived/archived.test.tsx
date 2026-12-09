import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createRestoreController, type RestoreDeps } from "../../../lib/batch/archived-restore";
import { EQUIPMENT, WATER, recipe } from "../../../lib/batch/fixture";
import type { ArchivedBatch } from "../../../lib/batch/repository";
import { buildBatchBody } from "../../../lib/batch/snapshot";
import { archiveBatch } from "../../../lib/batch/status";
import { createDocLock } from "../../../lib/outbox/doc-lock";
import { fakeChannels, fakeLocks, settle } from "../../../lib/outbox/doc-lock.fakes";
import { ArchivedList } from "./archived-list";

vi.mock("next/link", () => ({ default: ({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) => <a href={href} className={className}>{children}</a> }));

function archived(id: string, brewDate: string | null, name: string, og: number | null, fg: number | null): ArchivedBatch {
  const body = buildBatchBody({ recipeId: "r1", recipe: { ...recipe(), name }, equipment: EQUIPMENT, waterProfiles: WATER })!;
  return { id, version: 2, brewDate, body: archiveBatch({ ...body, status: "done" }), og, fg };
}

const render = (batches: ArchivedBatch[] | null) =>
  renderToStaticMarkup(<ArchivedList batches={batches} userId="u1" />).replaceAll("&#x27;", "'");

describe("ArchivedList", () => {
  it("lists name, brew date, status, measured numbers, a Batch log link and a Restore button", () => {
    const html = render([archived("b1", "2026-12-04", "Pale ale", 1.05, 1.01), archived("b2", null, "Old stout", null, null)]);
    expect(html).toMatch(/<h1[^>]*tabindex="-1"[^>]*>Archived batches<\/h1>/i);
    const items = html.split("<li").slice(1);
    expect(items).toHaveLength(2);
    expect(items[0]).toContain(">Pale ale</h2>");
    expect(items[0]).toContain('<time dateTime="2026-12-04">4 Dec 2026</time>');
    expect(items[0]).toContain("<dt>Status</dt><dd>Finished</dd>");
    expect(items[0]).toContain("<dt>Measured OG</dt><dd>1.050 SG</dd>");
    expect(items[0]).toContain("<dt>Measured FG</dt><dd>1.010 SG</dd>");
    expect(items[0]).toMatch(/<dt>Measured ABV<\/dt><dd>\d\.\d %<\/dd>/);
    expect(items[0]).toMatch(/<a href="\/batches\/b1"[^>]*>Batch log<\/a>/);
    expect(items[0]).toMatch(/<button[^>]*>Restore<\/button>/);
    expect(items[1]).toContain("<dd>No brew date</dd>");
    expect(items[1]).toContain("<dt>Measured OG</dt><dd>Not measured</dd>");
  });

  it.each([
    ["OG is missing", null, 1.01],
    ["FG is missing", 1.05, null],
    ["FG is above OG", 1.01, 1.05],
  ])("shows Not measured for ABV when %s", (_name, og, fg) => {
    expect(render([archived("b1", null, "Ale", og, fg)])).toContain("<dt>Measured ABV</dt><dd>Not measured</dd>");
  });

  it("says there are none for an empty list", () => {
    const html = render([]);
    expect(html).toContain("No archived batches.");
    expect(html).not.toContain("<li");
    expect(html).not.toContain('role="alert"');
  });

  it("shows one alert when the loader returns null", () => {
    const html = render(null);
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toContain("Couldn't load your archived batches.");
    expect(html).not.toContain("No archived batches.");
  });
});

let counter = 0;

function setup(options: { holdElsewhere?: boolean; commit?: () => Promise<void> } = {}) {
  const id = `archived-${++counter}`;
  const locks = fakeLocks();
  const channels = fakeChannels();
  const other = options.holdElsewhere ? createDocLock("batch", id, { locks, createChannel: channels }) : null;
  const calls: string[] = [];
  const committed: unknown[] = [];
  const outbox = {
    open: async (_table: string, _id: string, _schema: number, source: { body: unknown } | null) => (source ? { body: source.body, fromDraft: false } : null),
    commit: async (_table: string, _id: string, body: unknown) => {
      calls.push("commit");
      await options.commit?.();
      committed.push(body);
    },
    release: async () => (calls.push("release"), true),
  };
  const deps: RestoreDeps = {
    createLock: (docId) => createDocLock("batch", docId, { locks, createChannel: channels }),
    outbox: () => outbox,
    announcement: "Restored to your lists.",
  };
  return { id, controller: createRestoreController(deps), calls, committed, other };
}

describe("restore from the archived list", () => {
  it("commits the body without archived and with the same status, releases, removes the row, announces once and asks for focus", async () => {
    const { id, controller, calls, committed } = setup();
    const batch = archived(id, "2026-12-04", "Pale ale", null, null);
    await controller.restore({ id, version: batch.version, body: batch.body });
    expect(committed).toHaveLength(1);
    expect(committed[0]).not.toHaveProperty("archived");
    expect(committed[0]).toMatchObject({ status: "done" });
    expect(calls).toEqual(["commit", "release"]);
    const view = controller.getView();
    expect([...view.restored]).toEqual([id]);
    expect(view.announcement).toBe("Restored to your lists.");
    expect(view.focusHeading).toBe(true);
    expect(view.pending.size).toBe(0);
  });

  it("writes nothing and shows the open-elsewhere note when another tab holds the lock", async () => {
    const { id, controller, calls, other } = setup({ holdElsewhere: true });
    await settle();
    const batch = archived(id, null, "Pale ale", null, null);
    await controller.restore({ id, version: batch.version, body: batch.body });
    const view = controller.getView();
    expect(calls).toEqual([]);
    expect([...view.blocked]).toEqual([id]);
    expect(view.restored.size).toBe(0);
    expect(view.announcement).toBe("");
    other?.release();
  });

  it("does not announce while the commit is unresolved", async () => {
    let finish: () => void = () => undefined;
    const { id, controller } = setup({ commit: () => new Promise<void>((resolve) => (finish = resolve)) });
    const batch = archived(id, null, "Pale ale", null, null);
    const running = controller.restore({ id, version: batch.version, body: batch.body });
    await settle();
    expect(controller.getView().announcement).toBe("");
    expect([...controller.getView().pending]).toEqual([id]);
    finish();
    await running;
    expect(controller.getView().announcement).toBe("Restored to your lists.");
  });
});
