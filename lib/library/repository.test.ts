import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { createIngredient, listOwn, toIngredient, toStyle } from "./repository";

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
    expect(toIngredient({ id: "1", name: "Hop", kind: "hop", body: { alphaAcidPercent: 12 } })).toEqual({
      id: "1", name: "Hop", kind: "hop", body: { alphaAcidPercent: 12 },
    });
    expect(toIngredient({ id: "1", name: "Hop", kind: "hop", body: { alphaAcidPercent: 99 } })).toBeNull();
    expect(toIngredient({ id: "1", name: "Hop", kind: "misc", body: {} })).toBeNull();
    expect(toIngredient({ id: "1", name: "", kind: "hop", body: { alphaAcidPercent: 5 } })).toBeNull();
    expect(toStyle({ id: "2", name: "Pale", body: STYLE_BODY })?.name).toBe("Pale");
    expect(toStyle({ id: "2", name: "Pale", body: { ...STYLE_BODY, ogMin: 2 } })).toBeNull();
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
