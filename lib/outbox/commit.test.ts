import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDLE_MS, bindPageLifecycle, createCommitQueue } from "./commit";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("commit rules", () => {
  it("commits a text edit after 300 ms without typing", async () => {
    const commit = vi.fn();
    const queue = createCommitQueue<string>(commit);
    queue.stage("a");
    await vi.advanceTimersByTimeAsync(IDLE_MS - 1);
    queue.stage("ab");
    await vi.advanceTimersByTimeAsync(IDLE_MS - 1);
    expect(commit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(commit).toHaveBeenCalledExactlyOnceWith("ab");
  });

  it("commits immediately on blur, Enter, select, add, remove and reorder", async () => {
    const commit = vi.fn();
    const queue = createCommitQueue<string>(commit);
    queue.stage("typing");
    await queue.commit("typing done");
    expect(commit).toHaveBeenCalledExactlyOnceWith("typing done");
    await vi.advanceTimersByTimeAsync(IDLE_MS * 2);
    expect(commit).toHaveBeenCalledTimes(1);
    await queue.commit("selected");
    expect(commit).toHaveBeenLastCalledWith("selected");
  });

  it("commits the pending text when the page is hidden or unloaded", async () => {
    const hidden = new Map<string, () => void>();
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: (type: string, listener: () => void) => hidden.set(type, listener),
      removeEventListener: (type: string) => hidden.delete(type),
    });
    vi.stubGlobal("window", {
      addEventListener: (type: string, listener: () => void) => hidden.set(type, listener),
      removeEventListener: (type: string) => hidden.delete(type),
    });
    const commit = vi.fn();
    const queue = createCommitQueue<string>(commit);
    const unbind = bindPageLifecycle(() => void queue.flush());

    queue.stage("one");
    (document as { visibilityState: string }).visibilityState = "hidden";
    hidden.get("visibilitychange")?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(commit).toHaveBeenLastCalledWith("one");

    queue.stage("two");
    hidden.get("pagehide")?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(commit).toHaveBeenLastCalledWith("two");
    expect(commit).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(IDLE_MS * 2);
    expect(commit).toHaveBeenCalledTimes(2);

    unbind();
    expect(hidden.size).toBe(0);
  });
});
