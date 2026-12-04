import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { Outbox } from "../../../lib/outbox/outbox";
import { openDraftStore } from "../../../lib/outbox/store";
import type { Transport } from "../../../lib/outbox/types";
import { SCHEMA_VERSION, TABLE, newRecipeBody } from "../../../lib/recipe/body";
import { openRecipe } from "./open-recipe";

const USER = "user-1";
const ID = "recipe-1";

function parts() {
  const transport: Transport = {
    save: vi.fn(async () => {
      throw new Error("offline");
    }),
    sendEvents: vi.fn(async () => undefined),
    insertRow: vi.fn(async () => ({ status: "ok" as const })),
    keepRevision: vi.fn(async () => ({ status: "ok" as const })),
    refreshSession: vi.fn(async () => true),
    currentUserId: vi.fn(async () => USER),
  };
  return { store: openDraftStore(USER, new IDBFactory()), transport };
}

const outbox = () => new Outbox({ ownerId: USER, ...parts() });

const stale = { version: 1, body: newRecipeBody("Old") };
const never = () => false;

describe("openRecipe after a hand-over", () => {
  it("opens the unsynced draft when the fresh server read fails", async () => {
    const shared = parts();
    const first = new Outbox({ ownerId: USER, ...shared });
    await first.open(TABLE, ID, SCHEMA_VERSION, stale);
    await first.commit(TABLE, ID, newRecipeBody("Typed offline"));
    const second = new Outbox({ ownerId: USER, ...shared });
    const result = await openRecipe(second, ID, stale, async () => ({ status: "failed" }), never);
    expect(result).toMatchObject({ status: "ready" });
    expect((result as { body: { name: string } }).body.name).toBe("Typed offline");
  });

  it("reports failed, not missing, when the read fails and there is no draft", async () => {
    const result = await openRecipe(outbox(), ID, stale, async () => ({ status: "failed" }), never);
    expect(result).toEqual({ status: "failed" });
  });

  it("opens the fresh server row, not the stale page-load row", async () => {
    const fresh = { status: "found" as const, version: 4, body: newRecipeBody("Fresh") };
    const result = await openRecipe(outbox(), ID, stale, async () => fresh, never);
    expect((result as { body: { name: string } }).body.name).toBe("Fresh");
  });

  it("reports missing when the row is gone", async () => {
    expect(await openRecipe(outbox(), ID, stale, async () => ({ status: "missing" }), never)).toEqual({ status: "missing" });
  });

  it("opens the page-load row when no fresh read is wanted", async () => {
    const result = await openRecipe(outbox(), ID, stale, null, never);
    expect((result as { body: { name: string } }).body.name).toBe("Old");
  });

  it("gives up quietly when cancelled", async () => {
    expect(await openRecipe(outbox(), ID, stale, async () => ({ status: "missing" }), () => true)).toEqual({ status: "cancelled" });
  });
});
