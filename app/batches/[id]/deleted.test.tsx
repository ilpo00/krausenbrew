import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EQUIPMENT, WATER, recipe } from "../../../lib/batch/fixture";
import { buildBatchBody } from "../../../lib/batch/snapshot";
import { DeletedNotice } from "../../../lib/outbox/deleted-notice";
import { isDeleted, type DocStatus, type SyncStatus } from "../../../lib/outbox/types";
import { TEXT as RECIPE_TEXT } from "../../recipes/[id]/messages";
import { BatchEditor } from "./batch-editor";
import { BrewDayEditor } from "./brew-day/brew-day-editor";

const hook = vi.hoisted(() => ({ deleted: false }));

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("../../../lib/supabase/env", () => ({ getSupabaseEnv: () => ({ url: "http://x", anonKey: "k" }) }));
vi.mock("../../../lib/batch/use-batch-document", () => ({
  useBatchDocument: () => ({
    lockState: "held",
    writable: true,
    phase: "ready",
    deleted: hook.deleted,
    body: buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER }),
    view: { text: "Saving…", signIn: false },
    localStoreFailed: true,
    progress: "idle",
    edit: () => undefined,
    flush: () => undefined,
    isWritable: () => !hook.deleted,
    takeOver: () => undefined,
  }),
}));

const server = null;
const surfaces = {
  "batch page": () => renderToStaticMarkup(<BatchEditor userId="u" batchId="b1" server={server} readings={[]} tapSlot={null} />),
  "brew-day page": () => renderToStaticMarkup(<BrewDayEditor ui="1" userId="u" batchId="b1" server={server} />),
  "brew-day page, new look": () => renderToStaticMarkup(<BrewDayEditor ui="2" userId="u" batchId="b1" server={server} />),
};

const status = (value: SyncStatus, reason: string | null = null): DocStatus => ({ status: value, reason, localStoreFailed: false });

describe("a deleted document", () => {
  it("is only a rejection for the reason deleted", () => {
    expect(isDeleted(status("rejected", "deleted"))).toBe(true);
    expect(isDeleted(status("rejected", "invalid_body"))).toBe(false);
    expect(isDeleted(status("rejected", "not_found"))).toBe(false);
    expect(isDeleted(status("synced"))).toBe(false);
    expect(isDeleted(status("pending"))).toBe(false);
  });

  it.each(Object.entries(surfaces))("shows the %s as not found with no save status or controls", (_name, render) => {
    hook.deleted = false;
    expect(render()).toContain("Saving…");
    hook.deleted = true;
    const html = render().replaceAll("&#x27;", "'");
    expect(html).toMatch(/<p tabindex="-1"[^>]*>We couldn't find this batch\.<\/p>/);
    expect(html).not.toMatch(/Saving…|Saved|role="status"|role="alert"|<input|<textarea|<select|<fieldset/);
  });

  it("shows the recipe not-found text in a notice that can take focus", () => {
    const html = renderToStaticMarkup(<DeletedNotice text={RECIPE_TEXT.notFound} className="notice" />);
    expect(html).toBe('<p tabindex="-1" class="notice">We couldn&#x27;t find this recipe.</p>');
  });
});
