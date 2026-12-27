import type { SupabaseClient } from "@supabase/supabase-js";

const PAGE_SIZE = 1000;

type Row = { id: string; [column: string]: unknown };

export type AccountExport = {
  exported_at: string;
  recipes: Row[];
  batches: Row[];
  readings: Row[];
  equipment: Row[];
  water_profiles: Row[];
  ingredients: Row[];
  styles: Row[];
  recipe_generations: Row[];
};

async function readAll(supabase: SupabaseClient, table: string, softDeletes = true): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    let query = supabase.from(table).select("*").order("id").limit(PAGE_SIZE);
    if (softDeletes) query = query.is("deleted_at", null);
    const last = rows.at(-1);
    if (last) query = query.gt("id", last.id);
    const { data, error } = await query;
    if (error) throw error;
    // The server may cap a response below PAGE_SIZE, so only an empty page ends the table.
    if (data.length === 0) return rows;
    rows.push(...(data as Row[]));
  }
}

export async function buildExport(supabase: SupabaseClient, now: Date): Promise<AccountExport | null> {
  try {
    // Readings are read before batches, so none is dropped because its batch was created in between.
    const readings = await readAll(supabase, "reading", false);
    const recipes = await readAll(supabase, "recipe");
    const batches = await readAll(supabase, "batch");
    const batchIds = new Set(batches.map((batch) => batch.id));
    return {
      exported_at: now.toISOString(),
      recipes,
      batches,
      readings: readings.filter((reading) => batchIds.has(reading.batch_id as string)),
      equipment: await readAll(supabase, "equipment_profile"),
      water_profiles: await readAll(supabase, "water_profile"),
      ingredients: await readAll(supabase, "custom_ingredient"),
      styles: await readAll(supabase, "style"),
      recipe_generations: await readAll(supabase, "recipe_generation", false),
    };
  } catch {
    return null;
  }
}
