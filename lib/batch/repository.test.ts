import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { EQUIPMENT, WATER, recipe } from "./fixture";
import { listArchivedBatches, listFinishedBatches, listRecentBatches } from "./repository";
import { buildBatchBody } from "./snapshot";

type Result = { data: unknown; error: unknown };
type Call = { table: string; steps: [string, ...unknown[]][] };

function fakeClient(tables: Record<string, Result>, calls: Call[]) {
  return {
    from(table: string) {
      const call: Call = { table, steps: [] };
      calls.push(call);
      const chain: Record<string, unknown> = {
        then: (resolve: (value: Result) => void) => resolve(tables[table]),
      };
      for (const method of ["select", "is", "order", "limit", "in", "not", "neq", "eq", "or"]) {
        chain[method] = (...args: unknown[]) => (call.steps.push([method, ...args]), chain);
      }
      return chain;
    },
  } as unknown as SupabaseClient;
}

const BODY = buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER })!;

const batchRows = [
  { id: "b1", brew_date: "2026-12-04", body: BODY },
  { id: "b2", brew_date: null, body: BODY },
  { id: "bad", brew_date: null, body: { status: "planned" } },
];

describe("listRecentBatches", () => {
  it("asks for three live batches by brew date, nulls last, then newest, and their gravity readings in one query", async () => {
    const calls: Call[] = [];
    const client = fakeClient(
      {
        batch: { data: batchRows, error: null },
        reading: {
          data: [
            { id: "x1", batch_id: "b1", measured_at: "2026-12-05T10:00:00Z", gravity_sg: 1.04 },
            { id: "x2", batch_id: "b1", measured_at: "2026-12-07T10:00:00Z", gravity_sg: 1.012 },
            { id: "x3", batch_id: "b1", measured_at: "2026-12-06T10:00:00Z", gravity_sg: 1.02 },
            { id: "x4", batch_id: "b1", measured_at: "2026-12-08T10:00:00Z", gravity_sg: null },
          ],
          error: null,
        },
      },
      calls,
    );
    const result = await listRecentBatches(client);
    expect(calls).toEqual([
      {
        table: "batch",
        steps: [
          ["select", "id, brew_date, body"],
          ["neq", "status", "done"],
          ["or", "body->>archived.is.null,body->>archived.neq.true"],
          ["is", "deleted_at", null],
          ["order", "brew_date", { ascending: false, nullsFirst: false }],
          ["order", "created_at", { ascending: false }],
          ["limit", 3],
        ],
      },
      {
        table: "reading",
        steps: [
          ["select", "id, batch_id, measured_at, gravity_sg"],
          ["in", "batch_id", ["b1", "b2"]],
          ["not", "gravity_sg", "is", null],
        ],
      },
    ]);
    expect(result).toEqual({
      readingsLoaded: true,
      batches: [
        { id: "b1", brewDate: "2026-12-04", body: BODY, latestGravity: 1.012 },
        { id: "b2", brewDate: null, body: BODY, latestGravity: null },
      ],
    });
  });

  it("returns null when the batch query fails", async () => {
    const calls: Call[] = [];
    expect(await listRecentBatches(fakeClient({ batch: { data: null, error: { message: "x" } } }, calls))).toBeNull();
    expect(calls.map((call) => call.table)).toEqual(["batch"]);
  });

  it("keeps the batches without gravity when the readings query fails", async () => {
    const client = fakeClient({ batch: { data: batchRows, error: null }, reading: { data: null, error: { message: "x" } } }, []);
    expect(await listRecentBatches(client)).toEqual({
      readingsLoaded: false,
      batches: [
        { id: "b1", brewDate: "2026-12-04", body: BODY, latestGravity: null },
        { id: "b2", brewDate: null, body: BODY, latestGravity: null },
      ],
    });
  });

  it("skips the readings query when there are no batches", async () => {
    const calls: Call[] = [];
    expect(await listRecentBatches(fakeClient({ batch: { data: [], error: null } }, calls))).toEqual({ batches: [], readingsLoaded: true });
    expect(calls.map((call) => call.table)).toEqual(["batch"]);
  });
});

describe("listFinishedBatches", () => {
  it("asks for non-deleted, non-archived done batches by brew date, nulls last, then newest, capped at 100", async () => {
    const calls: Call[] = [];
    const client = fakeClient({ batch: { data: batchRows, error: null } }, calls);
    const result = await listFinishedBatches(client);
    expect(calls).toEqual([
      {
        table: "batch",
        steps: [
          ["select", "id, brew_date, body"],
          ["eq", "status", "done"],
          ["or", "body->>archived.is.null,body->>archived.neq.true"],
          ["is", "deleted_at", null],
          ["order", "brew_date", { ascending: false, nullsFirst: false }],
          ["order", "created_at", { ascending: false }],
          ["limit", 100],
        ],
      },
    ]);
    expect(result).toEqual([
      { id: "b1", brewDate: "2026-12-04", body: BODY, latestGravity: null },
      { id: "b2", brewDate: null, body: BODY, latestGravity: null },
    ]);
  });

  it("returns an empty list when there are none and null when the query fails", async () => {
    expect(await listFinishedBatches(fakeClient({ batch: { data: [], error: null } }, []))).toEqual([]);
    expect(await listFinishedBatches(fakeClient({ batch: { data: null, error: { message: "x" } } }, []))).toBeNull();
  });
});

describe("listArchivedBatches", () => {
  const readings = [
    { id: "x1", batch_id: "b1", measured_at: "2026-12-05T10:00:00Z", gravity_sg: 1.04, role: "og" },
    { id: "x2", batch_id: "b1", measured_at: "2026-12-06T10:00:00Z", gravity_sg: 1.05, role: "og" },
    { id: "x3", batch_id: "b1", measured_at: "2026-12-07T10:00:00Z", gravity_sg: 1.012, role: "fg" },
    { id: "x4", batch_id: "b1", measured_at: "2026-12-08T10:00:00Z", gravity_sg: 1.02, role: null },
  ];
  const rows = batchRows.map((row) => ({ ...row, version: 3 }));

  it("asks for live batches whose body is archived, newest brew date first, capped at 100, dropping invalid bodies", async () => {
    const calls: Call[] = [];
    const client = fakeClient({ batch: { data: rows, error: null }, reading: { data: readings, error: null } }, calls);
    const result = await listArchivedBatches(client);
    expect(calls[0]).toEqual({
      table: "batch",
      steps: [
        ["select", "id, version, brew_date, body"],
        ["eq", "body->>archived", "true"],
        ["is", "deleted_at", null],
        ["order", "brew_date", { ascending: false, nullsFirst: false }],
        ["order", "created_at", { ascending: false }],
        ["limit", 100],
      ],
    });
    expect(result?.batches.map((batch) => batch.id)).toEqual(["b1", "b2"]);
    expect(result?.batches[0]).toMatchObject({ version: 3, brewDate: "2026-12-04" });
  });

  it("attaches the latest accepted OG and FG reading of each batch, and null when absent", async () => {
    const client = fakeClient({ batch: { data: rows, error: null }, reading: { data: readings, error: null } }, []);
    const result = await listArchivedBatches(client);
    expect(result?.readingsLoaded).toBe(true);
    expect(result?.batches.map(({ id, og, fg }) => ({ id, og, fg }))).toEqual([
      { id: "b1", og: 1.05, fg: 1.012 },
      { id: "b2", og: null, fg: null },
    ]);
  });

  it("returns null when the batch query fails", async () => {
    const client = fakeClient({ batch: { data: null, error: { message: "boom" } }, reading: { data: [], error: null } }, []);
    expect(await listArchivedBatches(client)).toBeNull();
  });

  it("keeps the rows with no gravity when the reading query fails", async () => {
    const client = fakeClient({ batch: { data: rows, error: null }, reading: { data: null, error: { message: "boom" } } }, []);
    const result = await listArchivedBatches(client);
    expect(result?.readingsLoaded).toBe(false);
    expect(result?.batches.map(({ og, fg }) => ({ og, fg }))).toEqual([
      { og: null, fg: null },
      { og: null, fg: null },
    ]);
  });
});
