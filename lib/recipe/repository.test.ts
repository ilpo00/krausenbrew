import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { recipe } from "../batch/fixture";
import { PRESET, PRESET_NAME } from "../equipment/preset";
import { listEquipmentOrCreate, listRecipes, loadLatestRecipe } from "./repository";

type Result = { data: unknown; error: unknown };

function fakeClient(result: Result, steps: unknown[][] = []) {
  const chain: Record<string, unknown> = { maybeSingle: async () => result };
  for (const method of ["select", "is", "order", "limit"]) chain[method] = (...args: unknown[]) => (steps.push([method, ...args]), chain);
  return { from: (table: string) => (steps.push(["from", table]), chain) } as unknown as SupabaseClient;
}

describe("loadLatestRecipe", () => {
  it("loads the newest live recipe with its validated body", async () => {
    const steps: unknown[][] = [];
    const { water, ...withoutWater } = recipe();
    expect(water).toBeDefined();
    const loaded = await loadLatestRecipe(fakeClient({ data: { id: "r1", version: 4, name: "Pale ale", style_id: "s1", body: withoutWater }, error: null }, steps));
    expect(steps).toEqual([
      ["from", "recipe"],
      ["select", "id, version, name, style_id, body"],
      ["is", "deleted_at", null],
      ["order", "updated_at", { ascending: false }],
      ["limit", 1],
    ]);
    expect(loaded).toMatchObject({ status: "found", id: "r1", version: 4, name: "Pale ale", styleId: "s1" });
    expect(loaded.status === "found" && loaded.body.water).toBeDefined();
  });

  it("tells none from failed", async () => {
    expect(await loadLatestRecipe(fakeClient({ data: null, error: null }))).toEqual({ status: "none" });
    expect(await loadLatestRecipe(fakeClient({ data: null, error: { message: "x" } }))).toEqual({ status: "failed" });
    expect(await loadLatestRecipe(fakeClient({ data: { id: "r1", name: "x", style_id: null, body: {} }, error: null }))).toEqual({ status: "failed" });
  });
});

describe("listRecipes", () => {
  it("selects body and returns it validated, or null when it is invalid", async () => {
    const steps: unknown[][] = [];
    const { water, ...withoutWater } = recipe();
    expect(water).toBeDefined();
    const rows = [
      { id: "r1", name: "Good", updated_at: "2026-12-01T00:00:00Z", style_id: null, body: withoutWater },
      { id: "r2", name: "Bad", updated_at: "2026-11-01T00:00:00Z", style_id: null, body: {} },
    ];
    const chain: Record<string, unknown> = { then: (resolve: (value: unknown) => unknown) => resolve({ data: rows, error: null }) };
    for (const method of ["select", "is", "order"]) chain[method] = (...args: unknown[]) => (steps.push([method, ...args]), chain);
    const listed = await listRecipes({ from: () => chain } as unknown as SupabaseClient, null);
    expect(steps[0]).toEqual(["select", "id, name, updated_at, style_id, body"]);
    expect(listed?.map((row) => row.id)).toEqual(["r1", "r2"]);
    expect(listed?.[0].body).toMatchObject({ name: "Pale ale", water: expect.anything() });
    expect(listed?.[1].body).toBeNull();
  });
});

function equipmentClient(rows: { id: string; name: string; body: unknown }[], options: { listError?: boolean; insertError?: boolean } = {}) {
  const stored = [...rows];
  const inserts: Record<string, unknown>[] = [];
  const run = () => (options.listError ? { data: null, error: { message: "x" } } : { data: stored.map((row) => ({ ...row })), error: null });
  const chain: Record<string, unknown> = {
    then: (resolve: (value: unknown) => unknown) => resolve(run()),
    single: async () => {
      const row = inserts[inserts.length - 1];
      return options.insertError ? { data: null, error: { message: "x" } } : { data: { ...row, version: 1 }, error: null };
    },
    insert: (row: Record<string, unknown>) => {
      inserts.push(row);
      if (!options.insertError) stored.push({ id: row.id as string, name: row.name as string, body: row.body });
      return chain;
    },
  };
  for (const method of ["select", "is", "order", "limit"]) chain[method] = () => chain;
  return { client: { from: () => chain } as unknown as SupabaseClient, inserts };
}

describe("listEquipmentOrCreate", () => {
  it("inserts the preset once when the user has no profile and returns it", async () => {
    const { client, inserts } = equipmentClient([]);
    const options = await listEquipmentOrCreate(client);
    expect(inserts).toHaveLength(1);
    expect(options).toEqual([{ id: inserts[0].id, name: PRESET_NAME, body: PRESET }]);
  });

  it("returns an existing valid profile without inserting", async () => {
    const { client, inserts } = equipmentClient([{ id: "e1", name: "Mine", body: PRESET }]);
    expect(await listEquipmentOrCreate(client)).toEqual([{ id: "e1", name: "Mine", body: PRESET }]);
    expect(inserts).toEqual([]);
  });

  it("returns null without inserting when the first list fails", async () => {
    const { client, inserts } = equipmentClient([], { listError: true });
    expect(await listEquipmentOrCreate(client)).toBeNull();
    expect(inserts).toEqual([]);
  });

  it("returns an empty list without throwing when the insert fails", async () => {
    const { client } = equipmentClient([], { insertError: true });
    expect(await listEquipmentOrCreate(client)).toEqual([]);
  });
});
