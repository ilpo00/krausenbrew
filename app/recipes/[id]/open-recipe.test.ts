import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { Outbox } from "../../../lib/outbox/outbox";
import { openDraftStore } from "../../../lib/outbox/store";
import type { SaveRequest, Transport } from "../../../lib/outbox/types";
import { SCHEMA_VERSION, TABLE, newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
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

describe("openRecipe", () => {
  it("opens the unsynced draft when the fresh server read fails", async () => {
    const shared = parts();
    const first = new Outbox({ ownerId: USER, ...shared });
    await first.open(TABLE, ID, SCHEMA_VERSION, stale);
    await first.commit(TABLE, ID, newRecipeBody("Typed offline"));
    const second = new Outbox({ ownerId: USER, ...shared });
    const result = await openRecipe(second, ID, async () => ({ status: "failed" }), never);
    expect(result).toMatchObject({ status: "ready" });
    expect((result as { body: { name: string } }).body.name).toBe("Typed offline");
  });

  it("reports failed, not missing, when the read fails and there is no draft", async () => {
    const result = await openRecipe(outbox(), ID, async () => ({ status: "failed" }), never);
    expect(result).toEqual({ status: "failed" });
  });

  it("opens the fresh server row", async () => {
    const fresh = { status: "found" as const, version: 4, body: newRecipeBody("Fresh") };
    const result = await openRecipe(outbox(), ID, async () => fresh, never);
    expect((result as { body: { name: string } }).body.name).toBe("Fresh");
  });

  it("reports missing when the row is gone", async () => {
    expect(await openRecipe(outbox(), ID, async () => ({ status: "missing" }), never)).toEqual({ status: "missing" });
  });

  it("gives up quietly when cancelled", async () => {
    expect(await openRecipe(outbox(), ID, async () => ({ status: "missing" }), () => true)).toEqual({ status: "cancelled" });
  });
});

describe("openRecipe after the recipe was saved elsewhere or in an earlier visit", () => {
  const withBoil = (boilTimeMin: number): RecipeBody => ({ ...newRecipeBody("Ale"), boilTimeMin });

  function world() {
    const server = { version: 1, body: withBoil(60) as unknown };
    const requests: SaveRequest[] = [];
    const shared = parts();
    shared.transport.save = async (request) => {
      requests.push(request);
      if (request.expectedVersion !== server.version) return { status: "conflict", version: server.version, serverBody: server.body };
      server.version += 1;
      server.body = request.body;
      return { status: "ok", version: server.version };
    };
    const load = async () => ({ status: "found" as const, version: server.version, body: server.body as RecipeBody });
    return { server, requests, load, outbox: new Outbox({ ownerId: USER, ...shared }), next: () => new Outbox({ ownerId: USER, ...shared }) };
  }

  it("opens the saved version after a release and sends the next edit on top of it", async () => {
    const { server, requests, load, outbox } = world();
    await outbox.open(TABLE, ID, SCHEMA_VERSION, { version: 1, body: server.body });
    await outbox.commit(TABLE, ID, withBoil(90));
    expect(await outbox.release(TABLE, ID)).toBe(true);
    expect(server.version).toBe(2);

    const result = await openRecipe(outbox, ID, load, never);
    expect(result).toEqual({ status: "ready", body: withBoil(90) });
    await outbox.commit(TABLE, ID, { ...withBoil(90), name: "Renamed" });
    await outbox.send(TABLE, ID);
    expect(requests).toHaveLength(2);
    expect(requests[1]).toMatchObject({ expectedVersion: 2, overwriteReason: null, body: { name: "Renamed", boilTimeMin: 90 } });
    expect(outbox.conflict(TABLE, ID)).toBeNull();
  });

  it("keeps an unsent draft over a newer server row and reports the overwritten version", async () => {
    const { server, load, outbox, next } = world();
    await outbox.open(TABLE, ID, SCHEMA_VERSION, { version: 1, body: server.body });
    await outbox.commit(TABLE, ID, withBoil(90));
    server.version = 2;
    server.body = withBoil(75);

    const second = next();
    expect(await openRecipe(second, ID, load, never)).toEqual({ status: "ready", body: withBoil(90) });
    await second.send(TABLE, ID);
    expect(second.conflict(TABLE, ID)).toEqual({ version: 2, body: withBoil(75) });
    expect(server.body).toEqual(withBoil(90));
    await outbox.discard(TABLE, ID);
  });
});
