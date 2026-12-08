import { starters } from "@krausenbrew/catalog";
import { describe, expect, it, vi } from "vitest";
import { copyStarter } from "./copy-starter";
import { starterToBody } from "./starter";

const starter = starters[0];

function fakeOutbox(create: () => Promise<void> = async () => {}) {
  const calls: string[] = [];
  return {
    calls,
    create: vi.fn(async () => {
      calls.push("create");
      await create();
    }),
    insertRow: vi.fn(async () => {
      calls.push("insertRow");
    }),
  };
}

describe("copyStarter", () => {
  it("creates the recipe from the starter, then queues a starter_copied event after it, and returns the id", async () => {
    const outbox = fakeOutbox();
    const before = Date.now();
    const id = await copyStarter(outbox, starter);

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(outbox.create).toHaveBeenCalledWith("recipe", id, 1, starterToBody(starter));
    expect(outbox.calls).toEqual(["create", "insertRow"]);
    const [table, eventId, row, after] = outbox.insertRow.mock.calls[0] as unknown as [string, string, Record<string, unknown>, unknown];
    expect(table).toBe("client_event");
    expect(eventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(eventId).not.toBe(id);
    expect(row).toEqual({
      kind: "starter_copied",
      subject_table: "recipe",
      subject_id: id,
      payload: { slug: starter.slug },
      occurred_at: expect.any(String),
    });
    expect(Date.parse(row.occurred_at as string)).toBeGreaterThanOrEqual(before - 1000);
    expect(after).toEqual({ table: "recipe", id });
  });

  it("gives each copy a new recipe id", async () => {
    const outbox = fakeOutbox();
    expect(await copyStarter(outbox, starter)).not.toBe(await copyStarter(outbox, starter));
  });

  it("rejects and queues no event when create rejects", async () => {
    const outbox = fakeOutbox(async () => {
      throw new Error("store failed");
    });
    await expect(copyStarter(outbox, starter)).rejects.toThrow("store failed");
    expect(outbox.insertRow).not.toHaveBeenCalled();
  });

  it("rejects when there is no outbox", async () => {
    await expect(copyStarter(null, starter)).rejects.toThrow();
  });
});
