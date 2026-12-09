import { abv } from "@krausenbrew/brew-calc";
import type { SupabaseClient } from "@supabase/supabase-js";
import { validateBatchBody } from "../batch/body";
import { measuredGravities, toReading, type Reading } from "../batch/reading";
import type { Taste } from "../recipe/body";
import { readTaste } from "../recipe/taste";

export const SLOTS = [1, 2] as const;
export type TapSlot = (typeof SLOTS)[number];

export type TapBeer = {
  slot: TapSlot;
  batchId: string;
  name: string;
  styleName: string | null;
  abv: number;
  ibu: number;
  ebc: number;
  og: number;
  fg: number;
  brewDate: string | null;
  taste: Taste;
};

export type TapResult = { ok: true } | { ok: false };

export type LoadedTapSlot = { status: "found"; slot: TapSlot | null } | { status: "failed" };

const OK: TapResult = { ok: true };
const FAILED: TapResult = { ok: false };

const isSlot = (value: unknown): value is TapSlot => SLOTS.some((slot) => slot === value);

export async function listTaps(supabase: SupabaseClient): Promise<TapBeer[] | null> {
  try {
    const taps = await supabase.from("tap").select("slot, batch_id").order("slot", { ascending: true });
    if (taps.error) return null;
    const rows = taps.data.flatMap((row) => (isSlot(row.slot) ? [{ slot: row.slot, batchId: row.batch_id as string }] : []));
    if (rows.length === 0) return [];
    const batchIds = rows.map((row) => row.batchId);

    const batches = await supabase
      .from("batch")
      .select("id, recipe_id, brew_date, body")
      .in("id", batchIds)
      .eq("status", "done")
      .is("deleted_at", null);
    if (batches.error) return null;

    const recipeIds = batches.data.flatMap((row) => (row.recipe_id ? [row.recipe_id as string] : []));
    const styleIds = batches.data.flatMap((row) => {
      const styleId = validateBatchBody(row.body) ? row.body.recipe_snapshot.recipe.styleId : null;
      return styleId ? [styleId] : [];
    });
    const [readings, recipes, styles] = await Promise.all([
      supabase
        .from("reading")
        .select("id, batch_id, measured_at, gravity_sg, role")
        .in("batch_id", batchIds)
        .not("gravity_sg", "is", null),
      supabase.from("recipe").select("id, body").in("id", recipeIds).is("deleted_at", null),
      supabase.from("style").select("id, name").in("id", styleIds).is("deleted_at", null),
    ]);
    if (readings.error || recipes.error || styles.error) return null;

    const readingsByBatch = new Map<string, Reading[]>();
    for (const row of readings.data) {
      const reading = toReading(row, row.id);
      if (reading) readingsByBatch.set(row.batch_id, [...(readingsByBatch.get(row.batch_id) ?? []), reading]);
    }
    const tasteByRecipe = new Map(
      recipes.data.map((row) => [row.id as string, readTaste((row.body as { taste?: unknown } | null)?.taste)]),
    );
    const styleNames = new Map(styles.data.map((row) => [row.id as string, row.name as string]));

    return rows.flatMap(({ slot, batchId }) => {
      const row = batches.data.find((batch) => batch.id === batchId);
      if (!row || !validateBatchBody(row.body)) return [];
      const { numbers } = row.body.calc_snapshot;
      const { recipe } = row.body.recipe_snapshot;
      const measured = measuredGravities(readingsByBatch.get(batchId) ?? []);
      return [
        {
          slot,
          batchId,
          name: recipe.name,
          styleName: recipe.styleId ? (styleNames.get(recipe.styleId) ?? null) : null,
          abv: measured ? abv(measured.og, measured.fg) : numbers.abv,
          ibu: numbers.ibu,
          ebc: numbers.ebc,
          og: measured?.og ?? numbers.og,
          fg: measured?.fg ?? numbers.fg,
          brewDate: row.brew_date as string | null,
          taste: row.recipe_id ? (tasteByRecipe.get(row.recipe_id as string) ?? {}) : {},
        },
      ];
    });
  } catch {
    return null;
  }
}

export async function loadTapSlot(supabase: SupabaseClient, batchId: string): Promise<LoadedTapSlot> {
  const { data, error } = await supabase.from("tap").select("slot").eq("batch_id", batchId).maybeSingle();
  if (error) return { status: "failed" };
  return { status: "found", slot: data && isSlot(data.slot) ? data.slot : null };
}

export async function putOnTap(supabase: SupabaseClient, batchId: string, slot: TapSlot): Promise<TapResult> {
  try {
    const cleared = await supabase.from("tap").delete().eq("batch_id", batchId);
    if (cleared.error) return FAILED;
    const { error } = await supabase.from("tap").upsert({ slot, batch_id: batchId }, { onConflict: "owner_id,slot" });
    return error ? FAILED : OK;
  } catch {
    return FAILED;
  }
}

export async function takeOffTap(supabase: SupabaseClient, slot: TapSlot): Promise<TapResult> {
  try {
    const { error } = await supabase.from("tap").delete().eq("slot", slot);
    return error ? FAILED : OK;
  } catch {
    return FAILED;
  }
}
