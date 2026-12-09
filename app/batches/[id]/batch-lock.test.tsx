import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EQUIPMENT, WATER, recipe } from "../../../lib/batch/fixture";
import { LockNotice, ReadOnlyFrame, lockMessage } from "../../../lib/batch/lock-notice";
import { buildBatchBody } from "../../../lib/batch/snapshot";
import type { BatchBody } from "../../../lib/batch/body";
import { createDocLock } from "../../../lib/outbox/doc-lock";
import { fakeChannels, fakeLocks, settle } from "../../../lib/outbox/doc-lock.fakes";
import { createEditGate } from "../../../lib/outbox/edit-gate";
import { BatchView, type Actions } from "./batch-view";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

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
const body = () => buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER })!;

function page(writable: boolean) {
  return renderToStaticMarkup(
    <>
      {!writable && <LockNotice progress="idle" hasBatch onTakeOver={() => undefined} />}
      <ReadOnlyFrame writable={writable}>
        <BatchView body={body()} batchId="b1" recipeId="r1" tapSlot={null} readings={[]} actions={NOOP} />
      </ReadOnlyFrame>
    </>,
  );
}

let counter = 0;

describe("read-only batch page", () => {
  it("shows the notice and disables the details and readings controls inside the frame", () => {
    const html = page(false);
    expect(html).toContain("Open in another tab: edit here instead");
    expect(html).toContain('role="status"');
    const frame = html.slice(html.indexOf('<fieldset disabled=""'));
    expect(frame).toContain('id="brew-date"');
    expect(frame).toContain('id="batch-notes"');
    expect(frame).toContain('id="reading-kind"');
    expect(frame).toContain('id="reading-gravity"');
    expect(html).not.toContain("save-status");
  });

  it("puts the status select and the finish and archive buttons inside the disabled frame", () => {
    const frame = page(false).slice(page(false).indexOf('<fieldset disabled=""'));
    expect(frame).toContain('id="batch-status"');
    expect(frame).toContain(">Mark as finished</button>");
    expect(frame).toContain(">Archive</button>");
    const writable = page(true);
    expect(writable).toContain('id="batch-status"');
    expect(writable).not.toContain("<fieldset disabled");
  });

  it("keeps the links usable and shows no notice or disabled frame when writable", () => {
    expect(page(false)).toContain('href="/recipes/r1"');
    const html = page(true);
    expect(html).not.toContain("Open in another tab");
    expect(html).not.toContain("<fieldset disabled");
  });
});

describe("batch hand-over", () => {
  it("commits the staged note and the toggled tick, then releases, before the lock moves", async () => {
    const id = `batch-lock-${++counter}`;
    const calls: string[] = [];
    const gate = createEditGate<BatchBody>();
    gate.bind({
      commit: async (next) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        calls.push(`commit:${next.notes}:${(next.ticked ?? []).join(",")}`);
      },
      release: async () => {
        calls.push("release");
        return true;
      },
    });
    gate.open(body());
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    createDocLock("batch", id, { locks, createChannel, onYield: () => gate.yieldEdits() });
    const requester = createDocLock("batch", id, { locks, createChannel });
    requester.subscribe((state) => calls.push(`requester:${state}`));
    await settle();
    gate.edit((current) => ({ ...current, ticked: ["mash-water"] }), "now");
    gate.edit((current) => ({ ...current, notes: "typed just now" }), "stage");
    requester.requestHandover();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 30));
    await settle();
    expect(calls.filter((call) => call !== "requester:blocked")).toEqual([
      "commit::mash-water",
      "commit:typed just now:mash-water",
      "release",
      "requester:held",
    ]);
  });

  it("keeps the holder writable and tells the requester when the release is refused", async () => {
    const id = `batch-lock-${++counter}`;
    const gate = createEditGate<BatchBody>();
    gate.bind({ commit: async () => undefined, release: async () => false });
    gate.open(body());
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const holder = createDocLock("batch", id, { locks, createChannel, onYield: () => gate.yieldEdits() });
    holder.subscribe((state) => state === "blocked" && gate.lock());
    const requester = createDocLock("batch", id, { locks, createChannel });
    const refused = vi.fn();
    requester.onRefused(refused);
    await settle();
    requester.requestHandover();
    await settle();
    expect(holder.state()).toBe("held");
    expect(requester.state()).toBe("blocked");
    expect(gate.writable()).toBe(true);
    expect(refused).toHaveBeenCalledTimes(1);
    const html = renderToStaticMarkup(<LockNotice progress="refused" hasBatch onTakeOver={() => undefined} />);
    expect(html).toContain(lockMessage("refused", true).replace("'", "&#x27;"));
  });
});
