import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
  createIngredient,
  deleteIngredient,
  deleteStyle,
  listOwn,
  toIngredient,
  toStyle,
  updateIngredient,
  updateStyle,
} from "./repository";

const STYLE_BODY = { ogMin: 1.044, ogMax: 1.056, fgMin: 1.008, fgMax: 1.014, ibuMin: 20, ibuMax: 40, srmMin: 3, srmMax: 7, abvMin: 4.5, abvMax: 5.5 };

type Result = { data: unknown; error: unknown };

function fakeClient(tables: Record<string, Result>, calls: { table: string; filters: string[]; inserted?: unknown }[] = []) {
  return {
    from(table: string) {
      const call = { table, filters: [] as string[], inserted: undefined as unknown };
      calls.push(call);
      const chain: Record<string, unknown> = {
        select: () => chain,
        is: (column: string, value: unknown) => (call.filters.push(`${column} is ${String(value)}`), chain),
        order: () => chain,
        insert: (row: unknown) => ((call.inserted = row), chain),
        single: () => Promise.resolve(tables[table]),
        then: (resolve: (value: Result) => void) => resolve(tables[table]),
      };
      return chain;
    },
  } as unknown as SupabaseClient;
}

describe("row mapping", () => {
  it("maps valid rows and skips invalid ones", () => {
    expect(toIngredient({ id: "1", version: 1, name: "Hop", kind: "hop", body: { alphaAcidPercent: 12 } })).toEqual({
      id: "1", version: 1, name: "Hop", kind: "hop", body: { alphaAcidPercent: 12 },
    });
    expect(toIngredient({ id: "1", version: 1, name: "Hop", kind: "hop", body: { alphaAcidPercent: 99 } })).toBeNull();
    expect(toIngredient({ id: "1", version: 1, name: "Hop", kind: "misc", body: {} })).toBeNull();
    expect(toIngredient({ id: "1", version: 1, name: "", kind: "hop", body: { alphaAcidPercent: 5 } })).toBeNull();
    expect(toStyle({ id: "2", version: 1, name: "Pale", body: STYLE_BODY })?.name).toBe("Pale");
    expect(toStyle({ id: "2", version: 1, name: "Pale", body: { ...STYLE_BODY, ogMin: 2 } })).toBeNull();
  });
});

describe("listOwn", () => {
  it("lists live rows and drops rows that fail validation", async () => {
    const calls: { table: string; filters: string[] }[] = [];
    const client = fakeClient(
      {
        custom_ingredient: {
          data: [
            { id: "a", name: "Good", kind: "yeast", body: { attenuation: 0.8 } },
            { id: "b", name: "Bad", kind: "yeast", body: { attenuation: 80 } },
          ],
          error: null,
        },
        style: { data: [{ id: "c", name: "Pale", body: STYLE_BODY }, { id: "d", name: "Broken", body: {} }], error: null },
      },
      calls,
    );
    const own = await listOwn(client);
    expect(own?.ingredients.map((i) => i.id)).toEqual(["a"]);
    expect(own?.styles.map((s) => s.id)).toEqual(["c"]);
    expect(calls.map((c) => c.filters)).toEqual([["deleted_at is null"], ["deleted_at is null"]]);
  });

  it("returns null when either query fails", async () => {
    const client = fakeClient({ custom_ingredient: { data: null, error: { message: "x" } }, style: { data: [], error: null } });
    expect(await listOwn(client)).toBeNull();
  });
});

describe("createIngredient", () => {
  it("inserts a client-generated uuid with schema_version 1", async () => {
    const calls: { table: string; filters: string[]; inserted?: unknown }[] = [];
    const client = fakeClient(
      { custom_ingredient: { data: { id: "x", name: "Hop", kind: "hop", body: { alphaAcidPercent: 12 } }, error: null } },
      calls,
    );
    const result = await createIngredient(client, { name: "Hop", kind: "hop", body: { alphaAcidPercent: 12 } });
    expect(result.status).toBe("created");
    expect(calls[0].inserted).toMatchObject({ name: "Hop", kind: "hop", schema_version: 1, body: { alphaAcidPercent: 12 } });
    expect((calls[0].inserted as { id: string }).id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("reports failure on a database error", async () => {
    const client = fakeClient({ custom_ingredient: { data: null, error: { message: "x" } } });
    expect(await createIngredient(client, { name: "Hop", kind: "hop", body: { alphaAcidPercent: 12 } })).toEqual({ status: "failed" });
  });
});

function writeClient(result: Result) {
  const log: { table?: string; values?: Record<string, unknown>; filters: unknown[][]; removed: boolean } = { filters: [], removed: false };
  const chain: Record<string, unknown> = {
    update: (values: Record<string, unknown>) => ((log.values = values), chain),
    delete: () => ((log.removed = true), chain),
    eq: (column: string, value: unknown) => (log.filters.push(["eq", column, value]), chain),
    is: (column: string, value: unknown) => (log.filters.push(["is", column, value]), chain),
    select: () => chain,
    maybeSingle: () => Promise.resolve(result),
  };
  const client = { from: (table: string) => ((log.table = table), chain) } as unknown as SupabaseClient;
  return { client, log };
}

const HOP = { name: "Hop", body: { alphaAcidPercent: 12 } };
const PALE = { name: "Pale", body: STYLE_BODY };
const REF = { id: "row-1", version: 3 };
const LIVE_ROW = [["eq", "id", "row-1"], ["eq", "version", 3], ["is", "deleted_at", null]];

const UPDATES = [
  ["custom_ingredient", (client: SupabaseClient) => updateIngredient(client, REF, HOP), { id: "row-1", version: 4, kind: "hop", ...HOP }],
  ["style", (client: SupabaseClient) => updateStyle(client, REF, PALE), { id: "row-1", version: 4, ...PALE }],
] as const;

const DELETES = [
  ["custom_ingredient", (client: SupabaseClient) => deleteIngredient(client, REF)],
  ["style", (client: SupabaseClient) => deleteStyle(client, REF)],
] as const;

describe("updating a row", () => {
  it.each(UPDATES)("writes name and body to %s with the next version, on the live row only", async (table, run, row) => {
    const before = Date.now();
    const { client, log } = writeClient({ data: row, error: null });
    expect(await run(client)).toEqual({ status: "saved", item: row });
    expect(log.table).toBe(table);
    expect(log.values).toEqual({ name: row.name, body: row.body, version: 4, updated_at: expect.any(String) });
    expect(Date.parse(log.values!.updated_at as string)).toBeGreaterThanOrEqual(before);
    expect(log.filters).toEqual(LIVE_ROW);
  });

  it.each(UPDATES)("never reports success on %s for no matching row or a database error", async (_table, run) => {
    expect(await run(writeClient({ data: null, error: null }).client)).toEqual({ status: "stale" });
    expect(await run(writeClient({ data: null, error: { message: "x" } }).client)).toEqual({ status: "failed" });
  });
});

describe("deleting a row", () => {
  it.each(DELETES)("marks the %s row deleted with an update and never hard-deletes", async (table, run) => {
    const { client, log } = writeClient({ data: { id: "row-1" }, error: null });
    expect(await run(client)).toEqual({ status: "deleted" });
    expect(log.table).toBe(table);
    expect(log.values).toEqual({ deleted_at: expect.any(String), updated_at: expect.any(String), version: 4 });
    expect(log.filters).toEqual(LIVE_ROW);
    expect(log.removed).toBe(false);
  });

  it.each(DELETES)("never reports success on %s for no matching row or a database error", async (_table, run) => {
    expect(await run(writeClient({ data: null, error: null }).client)).toEqual({ status: "stale" });
    expect(await run(writeClient({ data: null, error: { message: "x" } }).client)).toEqual({ status: "failed" });
  });
});
