import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BLOCKED_GRACE_MS, createDocLock, lockName } from "./doc-lock";
import { fakeChannels, fakeLocks, settle } from "./doc-lock.fakes";

function pair(onYieldFirst: () => Promise<void> = async () => undefined) {
  const locks = fakeLocks();
  const createChannel = fakeChannels();
  const first = createDocLock("recipe", rid, { locks, createChannel, onYield: onYieldFirst });
  const second = createDocLock("recipe", rid, { locks, createChannel });
  return { locks, first, second };
}

let rid = "r0";
let counter = 0;
beforeEach(() => {
  rid = `r${++counter}`;
});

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
    expect(locks.held(lockName("recipe", rid))).toBe(true);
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
    const lock = createDocLock("recipe", rid);
    expect(lock.state()).toBe("unsupported");
    const seen: string[] = [];
    lock.subscribe((state) => seen.push(state));
    await settle();
    expect(seen).toEqual(["unsupported"]);
  });

  it("is unsupported without BroadcastChannel", () => {
    const lock = createDocLock("recipe", rid, { locks: fakeLocks(), createChannel: null });
    expect(lock.state()).toBe("unsupported");
  });

  it("is safe to mount twice: a released controller never makes the next one blocked", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const seen: string[] = [];
    const first = createDocLock("recipe", rid, { locks, createChannel });
    first.release();
    const second = createDocLock("recipe", rid, { locks, createChannel });
    second.subscribe((state) => seen.push(state));
    await settle();
    expect(second.state()).toBe("held");
    expect(seen).toEqual(["held"]);
  });

  it("is safe to mount twice after the first already holds the lock", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const first = createDocLock("recipe", rid, { locks, createChannel });
    await settle();
    expect(first.state()).toBe("held");
    first.release();
    const second = createDocLock("recipe", rid, { locks, createChannel });
    const seen: string[] = [];
    second.subscribe((state) => seen.push(state));
    await settle();
    expect(seen).toEqual(["held"]);
  });

  it("still reports blocked when another tab, not this one, holds the lock", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    createDocLock("recipe", rid, { locks, createChannel });
    await settle();
    const own = createDocLock("recipe", rid, { locks, createChannel });
    own.release();
    const next = createDocLock("recipe", rid, { locks, createChannel });
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(next.state()).toBe("blocked");
  });

  it("keeps the lock when the yield hook says the document can't be released", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const first = createDocLock("recipe", rid, { locks, createChannel, onYield: async () => false });
    const second = createDocLock("recipe", rid, { locks, createChannel });
    await settle();
    second.requestHandover();
    await settle();
    expect(first.state()).toBe("held");
    expect(second.state()).toBe("blocked");
  });

  it("tells a blocked tab when another tab became the holder", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const first = createDocLock("recipe", rid, { locks, createChannel });
    const second = createDocLock("recipe", rid, { locks, createChannel });
    const third = createDocLock("recipe", rid, { locks, createChannel });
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
    const holder = createDocLock("recipe", rid, { locks, createChannel, onYield: async () => undefined });
    await settle();
    const seen: string[] = [];
    holder.subscribe((state) => seen.push(state));
    createChannel(lockName("recipe", rid)).postMessage({ type: "handover", at: 0 });
    await settle();
    expect(holder.state()).toBe("held");
    expect(seen).toEqual([]);
  });

  it("tells the requester when the holder keeps the lock, and only then", async () => {
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    let keep = true;
    createDocLock("recipe", rid, { locks, createChannel, onYield: async () => !keep });
    const second = createDocLock("recipe", rid, { locks, createChannel });
    const refused = vi.fn();
    second.onRefused(refused);
    await settle();
    second.requestHandover();
    await settle();
    expect(refused).toHaveBeenCalledTimes(1);
    keep = false;
    second.requestHandover();
    await settle();
    await settle();
    expect(refused).toHaveBeenCalledTimes(1);
    expect(second.state()).toBe("held");
  });

  it("stays acquiring, never blocked, while its own released lock is still being freed", async () => {
    const locks = fakeLocks(30, true);
    const createChannel = fakeChannels();
    const first = createDocLock("recipe", rid, { locks, createChannel });
    first.release();
    const second = createDocLock("recipe", rid, { locks, createChannel });
    const seen: string[] = [];
    second.subscribe((state) => seen.push(state));
    await settle();
    expect(second.state()).toBe("acquiring");
    await new Promise((resolve) => setTimeout(resolve, 80));
    await settle();
    expect(seen).toEqual(["held"]);
  });
});

describe("doc lock after a reload or a vanished holder", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("ends held, never blocked, when the previous page instance releases after the new one requests", async () => {
    const pageEvents = new Map<string, Array<() => void>>();
    vi.stubGlobal("window", {
      addEventListener: (type: string, listener: () => void) => pageEvents.set(type, [...(pageEvents.get(type) ?? []), listener]),
      removeEventListener: () => undefined,
    });
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    const previous = createDocLock("recipe", rid, { locks, createChannel });
    await settle();
    pageEvents.get("pagehide")?.forEach((listener) => listener());
    const next = createDocLock("recipe", rid, { locks, createChannel });
    const seen: string[] = [];
    next.subscribe((state) => seen.push(state));
    await settle();
    expect(next.state()).toBe("acquiring");
    previous.release();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
    expect(next.state()).toBe("held");
    expect(seen).toEqual(["held"]);
  });

  it("reaches blocked with a real second holder, and hand-over still transfers the lock", async () => {
    const { first, second } = pair();
    await settle();
    expect(second.state()).toBe("blocked");
    second.requestHandover();
    await settle();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await settle();
    expect(first.state()).toBe("blocked");
    expect(second.state()).toBe("held");
  });

  it("becomes held by itself when a holder that never answers is gone, within the grace plus the lock release", async () => {
    vi.useFakeTimers();
    const locks = fakeLocks();
    const createChannel = fakeChannels();
    let crash: () => void = () => undefined;
    void locks.request(lockName("recipe", rid), () => new Promise<void>((resolve) => (crash = resolve)));
    await vi.advanceTimersByTimeAsync(10);
    const waiting = createDocLock("recipe", rid, { locks, createChannel });
    await vi.advanceTimersByTimeAsync(BLOCKED_GRACE_MS - 1);
    expect(waiting.state()).toBe("acquiring");
    await vi.advanceTimersByTimeAsync(10);
    expect(waiting.state()).toBe("blocked");
    crash();
    await vi.advanceTimersByTimeAsync(10);
    expect(waiting.state()).toBe("held");
  });
});
