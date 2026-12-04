import { describe, expect, it } from "vitest";
import { openBatch } from "./open-batch";

const row = { version: 1 };

describe("openBatch", () => {
  it("reloads the server row when the page's own row was missing and nothing is open (same-tab hand-over)", async () => {
    const seen: unknown[] = [];
    const opened = await openBatch(async (source) => (seen.push(source), source ? "doc" : null), {
      initial: null,
      fresh: async () => row,
      startFresh: false,
    });
    expect(opened).toBe("doc");
    expect(seen).toEqual([null, row]);
  });

  it("uses the page's row without a reload when it opens", async () => {
    let loads = 0;
    const opened = await openBatch(async (source) => (source ? "doc" : null), {
      initial: row,
      fresh: async () => (loads++, row),
      startFresh: false,
    });
    expect(opened).toBe("doc");
    expect(loads).toBe(0);
  });

  it("loads once and reports missing when the fresh row is gone too", async () => {
    let loads = 0;
    const opened = await openBatch(async (source) => (source ? "doc" : null), {
      initial: row,
      fresh: async () => (loads++, null),
      startFresh: true,
    });
    expect(opened).toBeNull();
    expect(loads).toBe(1);
  });
});
