import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { EQUIPMENT, WATER, recipe } from "../batch/fixture";
import { buildBatchBody } from "../batch/snapshot";
import { listTaps, loadTapSlot, putOnTap, takeOffTap } from "./repository";

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

function fakeClient(tables: Tables, options: { failOn?: string } = {}) {
  const fail = (table: string, verb: string) => options.failOn === `${table}.${verb}`;
  return {
    from(table: string) {
      const filters: ((row: Row) => boolean)[] = [];
      let order: string | null = null;
      let mutation: "delete" | null = null;
      const run = () => {
        if (fail(table, mutation ?? "select")) return { data: null, error: { message: "boom" } };
        const matching = tables[table].filter((row) => filters.every((keep) => keep(row)));
        if (mutation === "delete") {
          tables[table] = tables[table].filter((row) => !matching.includes(row));
          return { data: null, error: null };
        }
        const sorted = order ? [...matching].sort((a, b) => Number(a[order!]) - Number(b[order!])) : matching;
        return { data: sorted, error: null };
      };
      const chain: Record<string, unknown> = {
        then: (resolve: (value: unknown) => void) => resolve(run()),
        select: () => chain,
        delete: () => ((mutation = "delete"), chain),
        eq: (column: string, value: unknown) => (filters.push((row) => row[column] === value), chain),
        in: (column: string, values: unknown[]) => (filters.push((row) => values.includes(row[column])), chain),
        is: (column: string, value: unknown) => (filters.push((row) => (row[column] ?? null) === value), chain),
        not: (column: string, _operator: string, value: unknown) => (filters.push((row) => (row[column] ?? null) !== value), chain),
        order: (column: string) => ((order = column), chain),
        maybeSingle: () => Promise.resolve({ ...run(), data: (run().data as Row[] | null)?.[0] ?? null }),
        upsert: (row: Row) => {
          if (fail(table, "upsert")) return Promise.resolve({ data: null, error: { message: "boom" } });
          const taken = tables[table].find((existing) => existing.batch_id === row.batch_id);
          if (taken) return Promise.resolve({ data: null, error: { message: "duplicate key" } });
          tables[table] = [...tables[table].filter((existing) => existing.slot !== row.slot), row];
          return Promise.resolve({ data: null, error: null });
        },
      };
      return chain;
    },
  } as unknown as SupabaseClient;
}

const body = (name: string, styleId: string | null = null) => {
  const base = buildBatchBody({ recipeId: "r1", recipe: { ...recipe(), name, styleId }, equipment: EQUIPMENT, waterProfiles: WATER })!;
  return { ...base, status: "done" as const };
};

const reading = (batchId: string, role: "og" | "fg", gravity: number, day: number): Row => ({
  id: `${batchId}-${role}-${day}`,
  batch_id: batchId,
  role,
  gravity_sg: gravity,
  measured_at: `2026-12-0${day}T10:00:00Z`,
});

function world(extra: Partial<Tables> = {}): Tables {
  return {
    tap: [
      { slot: 1, batch_id: "b1" },
      { slot: 2, batch_id: "b2" },
    ],
    batch: [
      { id: "b1", recipe_id: "r1", brew_date: "2026-12-01", status: "done", deleted_at: null, body: body("Pale ale", "s1") },
      { id: "b2", recipe_id: "r2", brew_date: null, status: "done", deleted_at: null, body: body("Stout") },
      { id: "b3", recipe_id: null, brew_date: null, status: "done", deleted_at: null, body: body("Spare") },
    ],
    reading: [],
    recipe: [
      { id: "r1", deleted_at: null, body: { taste: { bitterness: 4, roast: 1 } } },
      { id: "r2", deleted_at: null, body: {} },
    ],
    style: [{ id: "s1", name: "American Pale Ale", deleted_at: null }],
    ...extra,
  };
}

describe("putOnTap", () => {
  it("puts a batch on an empty tap and replaces the beer on an occupied one", async () => {
    const tables = world({ tap: [{ slot: 2, batch_id: "b2" }] });
    const client = fakeClient(tables);
    expect(await putOnTap(client, "b1", 1)).toEqual({ ok: true });
    expect(tables.tap).toEqual(expect.arrayContaining([{ slot: 1, batch_id: "b1" }, { slot: 2, batch_id: "b2" }]));
    expect(await putOnTap(client, "b3", 2)).toEqual({ ok: true });
    expect(tables.tap.map((row) => `${row.slot}:${row.batch_id}`).sort()).toEqual(["1:b1", "2:b3"]);
  });

  it("moves a batch that is already on tap 1 to tap 2 and leaves it on tap 2 only", async () => {
    const tables = world({ tap: [{ slot: 1, batch_id: "b1" }, { slot: 2, batch_id: "b2" }] });
    expect(await putOnTap(fakeClient(tables), "b1", 2)).toEqual({ ok: true });
    expect(tables.tap).toEqual([{ slot: 2, batch_id: "b1" }]);
  });

  it("returns a failed result and never throws when the database errors or throws", async () => {
    expect(await putOnTap(fakeClient(world(), { failOn: "tap.upsert" }), "b1", 1)).toEqual({ ok: false });
    expect(await putOnTap(fakeClient(world(), { failOn: "tap.delete" }), "b1", 1)).toEqual({ ok: false });
    const throwing = { from: () => { throw new Error("offline"); } } as unknown as SupabaseClient;
    expect(await putOnTap(throwing, "b1", 1)).toEqual({ ok: false });
    expect(await takeOffTap(throwing, 1)).toEqual({ ok: false });
  });
});

describe("takeOffTap", () => {
  it("empties the tap and fails without throwing on an error", async () => {
    const tables = world();
    expect(await takeOffTap(fakeClient(tables), 1)).toEqual({ ok: true });
    expect(tables.tap).toEqual([{ slot: 2, batch_id: "b2" }]);
    expect(await takeOffTap(fakeClient(world(), { failOn: "tap.delete" }), 2)).toEqual({ ok: false });
  });
});

describe("loadTapSlot", () => {
  it("finds the tap a batch is on, none for a batch that is not on tap, and a failure", async () => {
    expect(await loadTapSlot(fakeClient(world()), "b2")).toEqual({ status: "found", slot: 2 });
    expect(await loadTapSlot(fakeClient(world()), "b3")).toEqual({ status: "found", slot: null });
    expect(await loadTapSlot(fakeClient(world(), { failOn: "tap.select" }), "b2")).toEqual({ status: "failed" });
  });
});

describe("listTaps", () => {
  it("returns the beer on each tap in tap order with name, style, frozen numbers and taste", async () => {
    const beers = (await listTaps(fakeClient(world())))!;
    const numbers = body("x").calc_snapshot.numbers;
    expect(beers.map((beer) => beer.slot)).toEqual([1, 2]);
    expect(beers[0]).toEqual({
      slot: 1,
      batchId: "b1",
      name: "Pale ale",
      styleName: "American Pale Ale",
      abv: numbers.abv,
      ibu: numbers.ibu,
      ebc: numbers.ebc,
      og: numbers.og,
      fg: numbers.fg,
      brewDate: "2026-12-01",
      taste: { bitterness: 4, roast: 1 },
    });
    expect(beers[1]).toMatchObject({ name: "Stout", styleName: null, brewDate: null, taste: {} });
  });

  it("is empty with nothing on tap", async () => {
    expect(await listTaps(fakeClient(world({ tap: [] })))).toEqual([]);
  });

  it("uses measured ABV when both OG and FG readings exist and FG is not above OG", async () => {
    const tables = world({
      reading: [reading("b1", "og", 1.06, 1), reading("b1", "fg", 1.01, 2), reading("b1", "og", 1.05, 3), reading("b1", "fg", 1.012, 3)],
    });
    const [first] = (await listTaps(fakeClient(tables)))!;
    expect(first.og).toBe(1.05);
    expect(first.fg).toBe(1.012);
    expect(first.abv).toBeCloseTo((1.05 - 1.012) * 131.25, 0);
    expect(first.abv).not.toBe(body("x").calc_snapshot.numbers.abv);
  });

  it("keeps the frozen ABV with only one reading, or when FG is above OG", async () => {
    const frozen = body("x").calc_snapshot.numbers;
    for (const readings of [[reading("b1", "og", 1.05, 1)], [reading("b1", "og", 1.04, 1), reading("b1", "fg", 1.05, 2)], [reading("b1", "fg", 1.01, 1)]]) {
      const [first] = (await listTaps(fakeClient(world({ reading: readings }))))!;
      expect(first).toMatchObject({ abv: frozen.abv, og: frozen.og, fg: frozen.fg });
    }
  });

  it("shows unset taste when the recipe is gone or deleted and when its taste is invalid", async () => {
    const tables = world({
      batch: [
        { id: "b1", recipe_id: null, brew_date: null, status: "done", deleted_at: null, body: body("Orphan") },
        { id: "b2", recipe_id: "r2", brew_date: null, status: "done", deleted_at: null, body: body("Soft deleted") },
      ],
      recipe: [{ id: "r2", deleted_at: "2026-12-05T00:00:00Z", body: { taste: { roast: 3 } } }],
    });
    expect((await listTaps(fakeClient(tables)))!.map((beer) => beer.taste)).toEqual([{}, {}]);
    const invalid = world({ recipe: [{ id: "r1", deleted_at: null, body: { taste: { roast: 9 } } }] });
    expect((await listTaps(fakeClient(invalid)))![0].taste).toEqual({});
  });

  it("skips a tap whose batch is no longer finished or was deleted", async () => {
    const tables = world();
    tables.batch[0] = { ...tables.batch[0], status: "fermenting" };
    tables.batch[1] = { ...tables.batch[1], deleted_at: "2026-12-05T00:00:00Z" };
    expect(await listTaps(fakeClient(tables))).toEqual([]);
  });

  it("returns null when any query fails", async () => {
    for (const failOn of ["tap.select", "batch.select", "reading.select", "recipe.select", "style.select"]) {
      expect(await listTaps(fakeClient(world(), { failOn }))).toBeNull();
    }
  });
});
