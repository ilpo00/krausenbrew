import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EQUIPMENT, WATER, recipe } from "../../../../lib/batch/fixture";
import { LockNotice, ReadOnlyFrame, lockMessage } from "../../../../lib/batch/lock-notice";
import { buildBatchBody } from "../../../../lib/batch/snapshot";
import type { BatchBody } from "../../../../lib/batch/body";
import { createDocLock } from "../../../../lib/outbox/doc-lock";
import { fakeChannels, fakeLocks, settle } from "../../../../lib/outbox/doc-lock.fakes";
import { createEditGate } from "../../../../lib/outbox/edit-gate";
import { Checklist } from "./checklist";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const body = () => buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER })!;

function page(writable: boolean) {
  return renderToStaticMarkup(
    <>
      {!writable && <LockNotice progress="idle" hasBatch onTakeOver={() => undefined} />}
      <ReadOnlyFrame writable={writable}>
        <Checklist body={body()} batchId="b1" onToggle={() => undefined} onGrainTemperature={() => undefined} onChangeBody={() => undefined} />
      </ReadOnlyFrame>
    </>,
  );
}

let counter = 0;

describe("read-only brew-day page", () => {
  it("shows the notice and puts every tick box inside a disabled frame", () => {
    const html = page(false);
    expect(html).toContain("Open in another tab: edit here instead");
    expect(html).toContain('role="status"');
    const frame = html.slice(html.indexOf('<fieldset disabled=""'));
    const boxes = html.match(/type="checkbox"/g) ?? [];
    expect(boxes.length).toBeGreaterThan(0);
    expect(frame.match(/type="checkbox"/g)).toHaveLength(boxes.length);
    expect(frame).toContain('href="/batches/b1#readings-title"');
  });

  it("is editable with no notice when writable", () => {
    const html = page(true);
    expect(html).not.toContain("Open in another tab");
    expect(html).not.toContain("<fieldset disabled");
  });
});

describe("brew-day hand-over", () => {
  it("commits the tick that was just toggled and releases before the lock moves", async () => {
    const id = `brew-day-lock-${++counter}`;
    const calls: string[] = [];
    const gate = createEditGate<BatchBody>();
    gate.bind({
      commit: async (next) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        calls.push(`commit:${(next.ticked ?? []).join(",")}`);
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
    requester.requestHandover();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 30));
    await settle();
    expect(calls.filter((call) => call !== "requester:blocked")).toEqual(["commit:mash-water", "release", "requester:held"]);
  });

  it("shows the refused text in the requester when the holder keeps its change", async () => {
    const id = `brew-day-lock-${++counter}`;
    const gate = createEditGate<BatchBody>();
    gate.bind({ commit: async () => undefined, release: async () => false });
    gate.open(body());
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const holder = createDocLock("batch", id, { locks, createChannel, onYield: () => gate.yieldEdits() });
    const requester = createDocLock("batch", id, { locks, createChannel });
    const refused = vi.fn();
    requester.onRefused(refused);
    await settle();
    requester.requestHandover();
    await settle();
    expect(holder.state()).toBe("held");
    expect(refused).toHaveBeenCalledTimes(1);
    expect(lockMessage("refused", true)).toContain("hasn't saved yet");
  });
});
