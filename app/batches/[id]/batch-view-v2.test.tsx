import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BatchBody } from "../../../lib/batch/body";
import { EQUIPMENT, WATER, recipe } from "../../../lib/batch/fixture";
import { LOCK_TEXT } from "../../../lib/batch/lock-notice";
import type { Reading } from "../../../lib/batch/reading";
import { buildBatchBody } from "../../../lib/batch/snapshot";
import type { DocStatus } from "../../../lib/outbox/types";
import { CLONE_WARNING } from "../../recipes/create/messages";
import { BatchEditor } from "./batch-editor";
import type { Actions, ReadingEntry } from "./batch-view";
import { BatchViewV2 } from "./batch-view-v2";
import { TEXT } from "./messages";
import styles from "./batch-v2.module.css";

const hook = vi.hoisted(() => ({ writable: true }));

vi.mock("next/link", () => ({
  default: ({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock("../../../lib/supabase/env", () => ({ getSupabaseEnv: () => ({ url: "http://x", anonKey: "k" }) }));
vi.mock("../../../lib/batch/use-batch-document", () => ({
  useBatchDocument: () => ({
    lockState: hook.writable ? "held" : "blocked",
    writable: hook.writable,
    phase: "ready",
    deleted: false,
    body: buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER }),
    view: { text: "Saved", signIn: false },
    localStoreFailed: false,
    progress: "idle",
    edit: () => undefined,
    flush: () => undefined,
    isWritable: () => hook.writable,
    takeOver: () => undefined,
  }),
}));

const NOOP: Actions = {
  setBrewDate: () => undefined,
  stageNotes: () => undefined,
  flushNotes: () => undefined,
  addReading: async () => true,
  dismiss: () => undefined,
  setStatus: () => undefined,
  finish: () => undefined,
  reopen: () => undefined,
  archive: () => undefined,
  restore: () => undefined,
  tap: { put: async () => true, takeOff: async () => true },
};
const SYNCED: DocStatus = { status: "synced", reason: null, localStoreFailed: false };
const REJECTED: DocStatus = { status: "rejected", reason: "invalid_row", localStoreFailed: false };
const body = (changes: Partial<BatchBody> = {}): BatchBody => ({
  ...buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER })!,
  ...changes,
});
const entry = (id: string, role: "og" | "fg", gravitySg: number, status = SYNCED): ReadingEntry => ({
  reading: { id, role, gravitySg, measuredAt: "2026-12-02T10:00:00Z" } satisfies Reading,
  status,
});
const render = (value = body(), readings: ReadingEntry[] = [], recipeId: string | null = "r1") =>
  renderToStaticMarkup(<BatchViewV2 body={value} batchId="b1" recipeId={recipeId} tapSlot={null} readings={readings} actions={NOOP} />);

const atRest = (html: string) => html.replace(/<details[\s\S]*?<\/details>/g, "");
const rows = (html: string) =>
  [...html.matchAll(/<details[^>]*>[\s\S]*?<\/details>/g)].map(([markup]) => ({
    title: markup.match(/<summary[^>]*>([^<]*)</)![1],
    open: /^<details[^>]* open=""/.test(markup),
    markup,
  }));
const row = (html: string, title: string) => rows(html).find((candidate) => candidate.title === title)!.markup;
const link = (html: string, href: string) => [...html.matchAll(/<a [^>]*>/g)].map(([tag]) => tag).filter((tag) => tag.includes(`href="${href}"`));
const classes = (tag: string) => (tag.match(/ class="([^"]*)"/)?.[1] ?? "").split(" ");
const primaries = (html: string) => [...html.matchAll(/<\w+[^>]*>/g)].filter(([tag]) => classes(tag).includes(styles.primary));
const BREW_DAY = "/batches/b1/brew-day";
const SHOPPING = "/batches/b1/shopping-list";
const ids = (html: string) => [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);

beforeEach(() => {
  hook.writable = true;
});

describe("BatchViewV2 at rest", () => {
  it("shows status, brew date and the measured OG, FG and ABV outside every row", () => {
    const html = atRest(render(body({ brewDate: "2026-12-20" }), [entry("a", "og", 1.051), entry("b", "fg", 1.012)]));
    expect(html).toMatch(/id="batch-status-label">Planned</);
    expect(html).toMatch(/<input id="brew-date" type="date"[^>]*value="2026-12-20"/);
    expect(html).toMatch(/<dt>OG<\/dt><dd>1\.051\u00a0SG<\/dd>/);
    expect(html).toMatch(/<dt>FG<\/dt><dd>1\.012\u00a0SG<\/dd>/);
    expect(html).toMatch(/<dt>ABV<\/dt><dd>5\.1\u00a0%<\/dd>/);
  });

  it("says Not measured for missing and rejected readings", () => {
    const html = atRest(render(body(), [entry("a", "og", 1.051, REJECTED)]));
    expect(html).not.toContain("1.051");
    expect(html.match(/>Not measured</g)).toHaveLength(3);
  });

  it.each(["planned", "brewing", "fermenting"] as const)("has Mark as finished outside the rows when %s", (status) => {
    const html = render(body({ status }));
    expect(atRest(html)).toContain(`>${TEXT.finish}</button>`);
    expect(html.split(TEXT.finish)).toHaveLength(2);
  });

  it("has no Mark as finished when finished", () => {
    expect(render(body({ status: "done" }))).not.toContain(TEXT.finish);
  });

  it("shows the clone note, archived note and FG-above-OG alert outside the rows", () => {
    const cloned = body({ archived: true });
    cloned.recipe_snapshot = { ...cloned.recipe_snapshot, recipe: { ...cloned.recipe_snapshot.recipe, clone: true, cloneOf: "Guinness Draught" } };
    const html = render(cloned, [entry("a", "og", 1.012), entry("b", "fg", 1.051)]);
    for (const note of [renderToStaticMarkup(<>{CLONE_WARNING}</>), "Clone of Guinness Draught", TEXT.archivedNote, TEXT.fgAboveOg]) {
      expect(atRest(html)).toContain(note);
      expect(html.split(note)).toHaveLength(2);
    }
    expect(html.match(/role="alert"/g)).toHaveLength(1);
  });
});

describe("BatchViewV2 next step", () => {
  it.each(["planned", "brewing"] as const)("makes Brew day the one primary action when %s", (status) => {
    const html = render(body({ status }));
    expect(styles.primary).toBeTruthy();
    expect(link(html, BREW_DAY)).toHaveLength(1);
    expect(link(atRest(html), BREW_DAY)).toHaveLength(1);
    expect(classes(link(html, BREW_DAY)[0])).toContain(styles.primary);
    expect(primaries(html)).toHaveLength(1);
    const finish = html.match(new RegExp(`<button[^>]*>${TEXT.finish}<`))![0];
    expect(classes(finish)).not.toContain(styles.primary);
    expect(classes(finish)).toContain(styles.secondary);
  });

  it.each(["fermenting", "done"] as const)("has no primary action and keeps Brew day in Links when %s", (status) => {
    const html = render(body({ status }));
    expect(primaries(html)).toHaveLength(0);
    expect(link(html, BREW_DAY)).toHaveLength(1);
    expect(link(row(html, "Links"), BREW_DAY)).toHaveLength(1);
  });

  it.each(["planned", "brewing", "fermenting", "done"] as const)("shows Shopping list once outside every row when %s", (status) => {
    const html = render(body({ status }));
    expect(link(html, SHOPPING)).toHaveLength(1);
    expect(link(atRest(html), SHOPPING)).toHaveLength(1);
  });

  it.each([
    ["r1", 'href="/recipes/r1"'],
    [null, TEXT.recipeDeleted],
  ])("keeps the recipe in Links when the recipe id is %s", (recipeId, held) => {
    const html = render(body(), [], recipeId);
    expect(row(html, "Links")).toContain(held);
    expect(atRest(html)).not.toContain(held);
  });
});

describe("BatchViewV2 rows", () => {
  it.each(["brewing", "done"] as const)("renders every row closed and titled once when %s", (status) => {
    const html = render(body({ status }));
    const titles = ["Links", "Status", ...(status === "done" ? ["Tap"] : []), "Numbers", "Fermentation", "Readings", "Notes"];
    expect(rows(html).map((candidate) => candidate.title)).toEqual(titles);
    expect(rows(html).some((candidate) => candidate.open)).toBe(false);
    expect(html).not.toContain("<h2");
    expect(new Set(ids(html)).size).toBe(ids(html).length);
  });

  it("holds the other v1 controls, links and numbers", () => {
    const html = render(body({ status: "brewing" }));
    expect(row(html, "Links")).toContain('href="/recipes/r1"');
    expect(row(html, "Status")).toContain('id="batch-status"');
    expect(row(html, "Status")).toContain(">Archive</button>");
    expect(row(html, "Numbers")).toContain("<table");
    expect(row(html, "Numbers")).toContain("Calculated");
    expect(row(html, "Fermentation")).toContain(TEXT.fermentationNote);
    expect(row(html, "Readings")).toContain('id="reading-gravity"');
    expect(row(html, "Notes")).toContain('id="batch-notes"');
  });

  it("holds Reopen, Restore and the tap controls when finished and archived", () => {
    const html = render(body({ status: "done", archived: true }), [], null);
    expect(row(html, "Links")).toContain(TEXT.recipeDeleted);
    expect(row(html, "Status")).toContain(">Reopen</button>");
    expect(row(html, "Status")).toContain(">Restore</button>");
    expect(row(html, "Tap")).toContain(">Put on tap</button>");
  });

  it("leaves Readings open, with the note and Dismiss, for a rejected reading", () => {
    const html = render(body(), [entry("a", "og", 1.051, REJECTED)]);
    expect(rows(html).filter((candidate) => candidate.open).map((candidate) => candidate.title)).toEqual(["Readings"]);
    expect(row(html, "Readings")).toContain("Dismiss rejected OG reading 1.051");
  });
});

describe("BatchEditor with the new look", () => {
  const editor = (v2?: boolean) =>
    renderToStaticMarkup(<BatchEditor userId="u" batchId="b1" server={null} readings={[]} tapSlot={null} v2={v2} />);

  it("renders the v2 view only when asked, with one of each status region", () => {
    expect(editor()).not.toContain("<details");
    expect(editor(false)).not.toContain("<details");
    const html = editor(true);
    expect(html).toContain("<details");
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html.match(/data-testid="save-status"/g)).toHaveLength(1);
    expect(new Set(ids(html)).size).toBe(ids(html).length);
  });

  it("without the lock shows the notice, disables the controls and keeps the rows as rows", () => {
    hook.writable = false;
    const html = editor(true);
    expect(html).toContain(LOCK_TEXT.takeOver);
    const frame = html.slice(html.indexOf('<fieldset disabled=""'));
    expect(frame).toContain(`>${TEXT.finish}</button>`);
    expect(frame).toContain('id="brew-date"');
    expect(rows(frame)).toHaveLength(6);
  });
});
