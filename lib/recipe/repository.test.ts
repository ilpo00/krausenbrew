import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { recipe } from "../batch/fixture";
import { loadLatestRecipe } from "./repository";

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
