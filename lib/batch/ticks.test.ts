import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { Outbox } from "../outbox/outbox";
import { openDraftStore } from "../outbox/store";
import { TransportError, type SaveRequest, type Transport } from "../outbox/types";
import { generateSteps } from "./brew-day";
import { SCHEMA_VERSION, TABLE, validateBatchBody, type BatchBody } from "./body";
import { EQUIPMENT, WATER, recipe } from "./fixture";
import { buildBatchBody } from "./snapshot";

const USER = "user-1";
const ID = "batch-1";
const body = () => buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER })!;

function setup(store = openDraftStore(USER, new IDBFactory()), online = true) {
  const requests: SaveRequest[] = [];
  const state = { online };
  const transport: Transport = {
    save: vi.fn(async (request: SaveRequest) => {
      if (!state.online) throw new TransportError("network");
      requests.push(request);
      return { status: "ok" as const, version: request.expectedVersion + 1 };
    }),
    sendEvents: vi.fn(async () => undefined),
    insertRow: vi.fn(async () => ({ status: "ok" as const })),
    keepRevision: vi.fn(async () => ({ status: "ok" as const })),
    refreshSession: vi.fn(async () => true),
    currentUserId: vi.fn(async () => USER),
  };
  return { outbox: new Outbox({ ownerId: USER, store, transport }), store, requests, state };
}

describe("ticks through the outbox", () => {
  it("saves the body with ticked through save_document for the batch table", async () => {
    const { outbox, requests } = setup();
    const server = { version: 1, body: body() };
    const opened = await outbox.open(TABLE, ID, SCHEMA_VERSION, server);
    await outbox.commit(TABLE, ID, { ...(opened!.body as BatchBody), ticked: ["mash-water", "mash"] });
    await vi.waitFor(() => expect(requests).toHaveLength(1), { timeout: 5000 });
    expect(requests[0]).toMatchObject({ table: TABLE, id: ID, expectedVersion: 1 });
    expect((requests[0].body as BatchBody).ticked).toEqual(["mash-water", "mash"]);
  });

  it("keeps a tick made offline and opens it again from the draft", async () => {
    const store = openDraftStore(USER, new IDBFactory());
    const first = setup(store, false);
    const server = { version: 1, body: body() };
    const opened = await first.outbox.open(TABLE, ID, SCHEMA_VERSION, server);
    await first.outbox.commit(TABLE, ID, { ...(opened!.body as BatchBody), ticked: ["mash"] });
    expect(first.requests).toEqual([]);

    const reopened = await setup(store).outbox.open(TABLE, ID, SCHEMA_VERSION, server);
    expect(reopened?.fromDraft).toBe(true);
    expect(validateBatchBody(reopened?.body)).toBe(true);
    expect((reopened?.body as BatchBody).ticked).toEqual(["mash"]);
  });

  it("opens a batch saved without ticked with nothing ticked", async () => {
    const { outbox } = setup();
    const opened = await outbox.open(TABLE, ID, SCHEMA_VERSION, { version: 1, body: body() });
    expect(validateBatchBody(opened?.body)).toBe(true);
    expect((opened?.body as BatchBody).ticked ?? []).toEqual([]);
  });
});

describe("ticks against the generated steps", () => {
  it("ignores stale ids, keeps pitch and leaves every new step unticked", () => {
    const base = recipe();
    const next = {
      ...base,
      fermentables: [
        ...base.fermentables,
        { ...base.fermentables[0], id: "fx", use: "extract" as const },
        { ...base.fermentables[0], id: "fl", use: "late" as const },
      ],
      fermentationSteps: [{ id: "p", name: "Primary", temperatureC: 18, days: 7 }],
    };
    const b = buildBatchBody({ recipeId: "r1", recipe: next, equipment: EQUIPMENT, waterProfiles: WATER })!;
    const steps = generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot);
    const ids = steps.map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length);
    const ticked = new Set(["pitch", "removed-id"]);
    const done = steps.filter((step) => ticked.has(step.id)).map((step) => step.id);
    expect(done).toEqual(["pitch"]);
    for (const id of ["grain", "grain-extract", "late-fl", "ferm-p"]) expect(ids).toContain(id);
  });

  it("keeps a saved dry-hop tick on the dry hop after the primary", () => {
    const base = recipe();
    const next = {
      ...base,
      hops: [...base.hops, { ...base.hops[0], id: "dry", use: "dryHop" as const }],
      fermentationSteps: [
        { id: "p", name: "Primary", temperatureC: 18, days: 7 },
        { id: "w", name: "Warm finish", temperatureC: 21, days: 3 },
      ],
    };
    const b = buildBatchBody({ recipeId: "r1", recipe: next, equipment: EQUIPMENT, waterProfiles: WATER })!;
    const steps = generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot);
    const ticked = new Set(["hop-dry"]);
    expect(steps.slice(-3).map((step) => [step.id, ticked.has(step.id)])).toEqual([
      ["ferm-p", false],
      ["hop-dry", true],
      ["ferm-w", false],
    ]);
  });
});
