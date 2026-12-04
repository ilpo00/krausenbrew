import { describe, expect, it, vi } from "vitest";
import { createDocLock } from "./doc-lock";
import { fakeChannels, fakeLocks, settle } from "./doc-lock.fakes";
import { createEditGate } from "./edit-gate";

type Body = { notes: string };

describe("edit gate", () => {
  it("commits a staged edit and releases before the lock moves, and ignores edits once locked", async () => {
    const calls: string[] = [];
    const gate = createEditGate<Body>();
    gate.bind({
      commit: async (next) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        calls.push(`commit:${next.notes}`);
      },
      release: async () => {
        calls.push("release");
        return true;
      },
    });
    gate.open({ notes: "" });
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const holder = createDocLock("batch", "gate-1", { locks, createChannel, onYield: () => gate.yieldEdits() });
    const requester = createDocLock("batch", "gate-1", { locks, createChannel });
    requester.subscribe((state) => calls.push(`requester:${state}`));
    await settle();
    gate.edit((current) => ({ ...current, notes: "typed" }), "stage");
    requester.requestHandover();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
    expect(calls.filter((call) => call !== "requester:blocked")).toEqual(["commit:typed", "release", "requester:held"]);
    expect(holder.state()).toBe("blocked");
    expect(gate.edit((current) => ({ ...current, notes: "late" }), "now")).toBeNull();
  });

  it("stays writable and reports kept when the release is refused", async () => {
    const commit = vi.fn(async () => undefined);
    const gate = createEditGate<Body>();
    gate.bind({ commit, release: async () => false });
    gate.open({ notes: "" });
    expect(await gate.yieldEdits()).toBe(false);
    expect(gate.writable()).toBe(true);
    expect(gate.kept()).toBe(true);
    expect(gate.kept()).toBe(false);
  });

  it("never commits before it is opened", async () => {
    const commit = vi.fn(async () => undefined);
    const gate = createEditGate<Body>();
    gate.bind({ commit, release: async () => true });
    expect(gate.edit((current) => current, "now")).toBeNull();
    await gate.flush();
    expect(commit).not.toHaveBeenCalled();
  });
});
