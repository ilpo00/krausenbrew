import { describe, expect, it, vi } from "vitest";
import { startWakeLock } from "./use-wake-lock";

function setup(wakeLock?: { request: unknown }) {
  const doc = new EventTarget() as EventTarget & { visibilityState: DocumentVisibilityState };
  doc.visibilityState = "visible";
  const show = (state: DocumentVisibilityState) => {
    doc.visibilityState = state;
    doc.dispatchEvent(new Event("visibilitychange"));
  };
  return { doc, show, nav: { wakeLock } as Parameters<typeof startWakeLock>[0] };
}

function sentinel() {
  const listeners: (() => void)[] = [];
  return {
    release: vi.fn(async () => undefined),
    addEventListener: (_type: "release", listener: () => void) => listeners.push(listener),
    fire: () => listeners.forEach((listener) => listener()),
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("startWakeLock", () => {
  it("requests a screen lock on start and releases it on stop", async () => {
    const first = sentinel();
    const request = vi.fn(async () => first);
    const { nav, doc } = setup({ request });
    const stop = startWakeLock(nav, doc);
    await flush();
    expect(request).toHaveBeenCalledExactlyOnceWith("screen");
    stop();
    expect(first.release).toHaveBeenCalledOnce();
  });

  it("requests again when the page becomes visible after the lock was released", async () => {
    const first = sentinel();
    const second = sentinel();
    const request = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
    const { nav, doc, show } = setup({ request });
    const stop = startWakeLock(nav, doc);
    await flush();
    show("hidden");
    first.fire();
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    show("visible");
    await flush();
    expect(request).toHaveBeenCalledTimes(2);
    stop();
    expect(second.release).toHaveBeenCalledOnce();
  });

  it("does not request again while a lock is still held", async () => {
    const request = vi.fn(async () => sentinel());
    const { nav, doc, show } = setup({ request });
    const stop = startWakeLock(nav, doc);
    await flush();
    show("hidden");
    show("visible");
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    stop();
  });

  it("does nothing where the Wake Lock API is missing", async () => {
    const { nav, doc, show } = setup(undefined);
    const stop = startWakeLock(nav, doc);
    show("visible");
    await flush();
    expect(() => stop()).not.toThrow();
  });

  it("swallows a rejected request and tries again on the next visibility change", async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error("denied")).mockResolvedValueOnce(sentinel());
    const { nav, doc, show } = setup({ request });
    const stop = startWakeLock(nav, doc);
    await flush();
    show("visible");
    await flush();
    expect(request).toHaveBeenCalledTimes(2);
    stop();
  });

  it("stops listening after stop", async () => {
    const request = vi.fn(async () => sentinel());
    const { nav, doc, show } = setup({ request });
    const stop = startWakeLock(nav, doc);
    await flush();
    stop();
    show("visible");
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
  });
});
