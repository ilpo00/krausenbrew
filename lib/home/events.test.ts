import { describe, expect, it, vi } from "vitest";
import { recordHomeContinue } from "./events";

describe("recordHomeContinue", () => {
  it("queues one home_continue row for the recipe with no parent", async () => {
    const outbox = { insertRow: vi.fn(async () => {}) };
    await recordHomeContinue(outbox, "r1");
    expect(outbox.insertRow).toHaveBeenCalledTimes(1);
    const [table, id, row, after] = outbox.insertRow.mock.calls[0] as unknown as [string, string, Record<string, unknown>, unknown];
    expect(table).toBe("client_event");
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(row).toEqual({ kind: "home_continue", subject_table: "recipe", subject_id: "r1", payload: { target: "recipe" }, occurred_at: expect.any(String) });
    expect(new Date(row.occurred_at as string).toISOString()).toBe(row.occurred_at);
    expect(after).toBeNull();
  });

  it("resolves without an outbox", async () => {
    await expect(recordHomeContinue(null, "r1")).resolves.toBeUndefined();
  });

  it("resolves when insertRow rejects", async () => {
    const outbox = {
      insertRow: vi.fn(async () => {
        throw new Error("store failed");
      }),
    };
    await expect(recordHomeContinue(outbox, "r1")).resolves.toBeUndefined();
    expect(outbox.insertRow).toHaveBeenCalledTimes(1);
  });
});
