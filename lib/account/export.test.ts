import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { buildExport } from "./export";

type Row = { id: string; [column: string]: unknown };

function fakeClient(tables: Record<string, Row[]>, { cap = 1000, failing = "" } = {}) {
  return {
    from(table: string) {
      const filters: ((row: Row) => boolean)[] = [];
      let limit = Infinity;
      let ordered = false;
      const query = {
        select: () => query,
        order: () => ((ordered = true), query),
        limit: (count: number) => ((limit = count), query),
        is: (column: string, value: null) => (filters.push((row) => (row[column] ?? null) === value), query),
        gt: (column: string, value: string) => (filters.push((row) => (row[column] as string) > value), query),
        then(resolve: (result: unknown) => void) {
          if (table === failing) return resolve({ data: null, error: { message: "boom" } });
          const rows = (tables[table] ?? []).filter((row) => filters.every((keep) => keep(row)));
          if (ordered) rows.sort((a, b) => a.id.localeCompare(b.id));
          resolve({ data: rows.slice(0, Math.min(limit, cap)), error: null });
        },
      };
      return query;
    },
  } as unknown as SupabaseClient;
}

const NOW = new Date("2026-12-12T10:00:00Z");
const TABLES = {
  recipes: "recipe",
  batches: "batch",
  readings: "reading",
  equipment: "equipment_profile",
  water_profiles: "water_profile",
  ingredients: "custom_ingredient",
  styles: "style",
  recipe_generations: "recipe_generation",
} as const;

describe("buildExport", () => {
  it("fills each key from its own table", async () => {
    const tables = Object.fromEntries(
      Object.values(TABLES).map((table) => [table, [{ id: `${table}-1`, batch_id: "batch-1", extra: table }]]),
    );
    const data = await buildExport(fakeClient(tables), NOW);
    expect(Object.keys(data!)).toEqual(["exported_at", ...Object.keys(TABLES)]);
    expect(data!.exported_at).toBe("2026-12-12T10:00:00.000Z");
    for (const [key, table] of Object.entries(TABLES)) {
      expect(data![key as keyof typeof TABLES]).toEqual(tables[table]);
    }
  });

  it("gives an empty list for an empty table", async () => {
    const data = await buildExport(fakeClient({}), NOW);
    for (const key of Object.keys(TABLES)) expect(data![key as keyof typeof TABLES]).toEqual([]);
  });

  it("keeps the prompt, references and date of every recipe creator row, with no deleted_at filter", async () => {
    const rows = [
      { id: "g1", status: "done", prompt: "A hazy IPA", reference_inputs: [{ name: "Citra" }], created_at: "2026-12-10T08:00:00Z", deleted_at: "x" },
      { id: "g2", status: "pending", prompt: "A dry stout", reference_inputs: [], created_at: "2026-12-11T08:00:00Z" },
    ];
    const data = await buildExport(fakeClient({ recipe_generation: rows }), NOW);
    expect(data!.recipe_generations).toEqual(rows);
  });

  it("leaves out soft-deleted rows and the readings of soft-deleted batches", async () => {
    const tables: Record<string, Row[]> = {};
    for (const table of Object.values(TABLES)) {
      tables[table] = [
        { id: "live", deleted_at: null },
        { id: "gone", deleted_at: "2026-12-01T00:00:00Z" },
      ];
    }
    tables.reading = [
      { id: "r1", batch_id: "live" },
      { id: "r2", batch_id: "gone" },
    ];
    const data = await buildExport(fakeClient(tables), NOW);
    for (const key of Object.keys(TABLES).filter((key) => key !== "readings" && key !== "recipe_generations")) {
      expect(data![key as keyof typeof TABLES].map((row) => row.id)).toEqual(["live"]);
    }
    expect(data!.readings.map((row) => row.id)).toEqual(["r1"]);
  });

  it("reads past the response cap without duplicates", async () => {
    const readings = Array.from({ length: 2500 }, (_, i) => ({ id: String(i).padStart(5, "0"), batch_id: "b1" }));
    for (const cap of [1000, 300]) {
      const data = await buildExport(fakeClient({ batch: [{ id: "b1" }], reading: [...readings].reverse() }, { cap }), NOW);
      expect(data!.readings).toEqual(readings);
    }
  });

  it("returns nothing when any table fails to read", async () => {
    for (const failing of Object.values(TABLES)) {
      expect(await buildExport(fakeClient({ recipe: [{ id: "1" }] }, { failing }), NOW)).toBeNull();
    }
  });
});
