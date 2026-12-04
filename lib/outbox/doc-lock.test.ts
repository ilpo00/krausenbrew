import { afterEach, describe, expect, it, vi } from "vitest";
import { createDocLock, lockName } from "./doc-lock";
import { fakeChannels, fakeLocks, settle } from "./doc-lock.fakes";

function pair(onYieldFirst: () => Promise<void> = async () => undefined) {
  const locks = fakeLocks();
  const createChannel = fakeChannels();
  const first = createDocLock("recipe", "r1", { locks, createChannel, onYield: onYieldFirst });
  const second = createDocLock("recipe", "r1", { locks, createChannel });
  return { locks, first, second };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("doc lock", () => {
  it("names the lock after the table and id", () => {
    expect(lockName("recipe", "abc")).toBe("doc:recipe:abc");
  });

  it("lets the first controller hold and blocks the second", async () => {
    const { locks, first, second } = pair();
    expect([first.state(), second.state()]).toEqual(["acquiring", "acquiring"]);
    await settle();
    expect(first.state()).toBe("held");
    expect(second.state()).toBe("blocked");
    expect(locks.held("doc:recipe:r1")).toBe(true);
  });

  it("hands over: the holder yields first, then the requester holds", async () => {
    const order: string[] = [];
    const { first, second } = pair(async () => {
      order.push("yield");
      await new Promise((resolve) => setTimeout(resolve, 5));
      order.push("yielded");
    });
    first.subscribe((state) => order.push(`first:${state}`));
    second.subscribe((state) => order.push(`second:${state}`));
    await settle();
    second.requestHandover();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
    expect(first.state()).toBe("blocked");
    expect(second.state()).toBe("held");
    expect(order.filter((entry) => entry !== "second:blocked" && entry !== "second:held" && !entry.startsWith("first:held"))).toEqual([
      "first:blocked",
      "yield",
      "yielded",
    ]);
    expect(order.indexOf("yielded")).toBeLessThan(order.indexOf("second:held"));
  });

  it("lets the original holder take the lock back the same way", async () => {
    const { first, second } = pair();
    await settle();
    second.requestHandover();
    await settle();
    first.requestHandover();
    await settle();
    expect(first.state()).toBe("held");
    expect(second.state()).toBe("blocked");
  });

  it("gives the lock to a waiting controller when the holder releases", async () => {
    const { first, second } = pair();
    await settle();
    first.release();
    await settle();
    expect(second.state()).toBe("held");
  });

  it("does nothing when a held controller asks for a handover", async () => {
    const { first } = pair();
    await settle();
    first.requestHandover();
    await settle();
    expect(first.state()).toBe("held");
  });

  it("is unsupported without navigator.locks", async () => {
    vi.stubGlobal("navigator", {});
    const lock = createDocLock("recipe", "r1");
    expect(lock.state()).toBe("unsupported");
    const seen: string[] = [];
    lock.subscribe((state) => seen.push(state));
    await settle();
    expect(seen).toEqual(["unsupported"]);
  });

  it("is unsupported without BroadcastChannel", () => {
    const lock = createDocLock("recipe", "r1", { locks: fakeLocks(), createChannel: null });
    expect(lock.state()).toBe("unsupported");
  });

  it("is safe to mount twice: a released controller never makes the next one blocked", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const seen: string[] = [];
    const first = createDocLock("recipe", "r1", { locks, createChannel });
    first.release();
    const second = createDocLock("recipe", "r1", { locks, createChannel });
    second.subscribe((state) => seen.push(state));
    await settle();
    expect(second.state()).toBe("held");
    expect(seen).toEqual(["held"]);
  });

  it("is safe to mount twice after the first already holds the lock", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const first = createDocLock("recipe", "r1", { locks, createChannel });
    await settle();
    expect(first.state()).toBe("held");
    first.release();
    const second = createDocLock("recipe", "r1", { locks, createChannel });
    const seen: string[] = [];
    second.subscribe((state) => seen.push(state));
    await settle();
    expect(seen).toEqual(["held"]);
  });

  it("still reports blocked when another tab, not this one, holds the lock", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    createDocLock("recipe", "r1", { locks, createChannel });
    await settle();
    const own = createDocLock("recipe", "r1", { locks, createChannel });
    own.release();
    const next = createDocLock("recipe", "r1", { locks, createChannel });
    await settle();
    expect(next.state()).toBe("blocked");
  });

  it("keeps the lock when the yield hook says the document can't be released", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const first = createDocLock("recipe", "r1", { locks, createChannel, onYield: async () => false });
    const second = createDocLock("recipe", "r1", { locks, createChannel });
    await settle();
    second.requestHandover();
    await settle();
    expect(first.state()).toBe("held");
    expect(second.state()).toBe("blocked");
  });

  it("tells a blocked tab when another tab became the holder", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const first = createDocLock("recipe", "r1", { locks, createChannel });
    const second = createDocLock("recipe", "r1", { locks, createChannel });
    const third = createDocLock("recipe", "r1", { locks, createChannel });
    const heard = vi.fn();
    third.onOtherHeld(heard);
    await settle();
    heard.mockClear();
    third.requestHandover();
    await settle();
    await settle();
    expect(second.state()).toBe("held");
    expect(first.state()).toBe("blocked");
    expect(third.state()).toBe("blocked");
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("ignores a hand-over request sent before it became the holder", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const holder = createDocLock("recipe", "r1", { locks, createChannel, onYield: async () => undefined });
    await settle();
    const seen: string[] = [];
    holder.subscribe((state) => seen.push(state));
    createChannel(lockName("recipe", "r1")).postMessage({ type: "handover", at: 0 });
    await settle();
    expect(holder.state()).toBe("held");
    expect(seen).toEqual([]);
  });
});
