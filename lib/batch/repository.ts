import type { SupabaseClient } from "@supabase/supabase-js";
import { validateBatchBody, type BatchBody, type BatchStatus } from "./body";
import { latestByRole, toReading, type Reading } from "./reading";

export type LoadedBatch =
  | { status: "found"; version: number; recipeId: string | null; body: BatchBody }
  | { status: "missing" | "failed" };

export type RecentBatch = { id: string; brewDate: string | null; body: BatchBody; latestGravity: number | null };
export type RecentBatches = { batches: RecentBatch[]; readingsLoaded: boolean };

export type ArchivedBatch = { id: string; version: number; brewDate: string | null; body: BatchBody; og: number | null; fg: number | null };
export type ArchivedBatches = { batches: ArchivedBatch[]; readingsLoaded: boolean };

export type BatchSummary = { id: string; status: BatchStatus; brewDate: string | null; createdAt: string };

export async function loadBatch(supabase: SupabaseClient, id: string): Promise<LoadedBatch> {
  const { data, error } = await supabase
    .from("batch")
    .select("version, recipe_id, body")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return { status: "failed" };
  if (!data) return { status: "missing" };
  if (!validateBatchBody(data.body)) return { status: "failed" };
  return { status: "found", version: Number(data.version), recipeId: data.recipe_id, body: data.body };
}

const READING_PAGE = 1000;

export async function listReadings(supabase: SupabaseClient, batchId: string): Promise<Reading[] | null> {
  const readings: Reading[] = [];
  // A RAPT Pill can send more rows than one response holds.
  for (let from = 0; ; from += READING_PAGE) {
    const { data, error } = await supabase
      .from("reading")
      .select("id, measured_at, gravity_sg, temperature_c, role")
      .eq("batch_id", batchId)
      .order("measured_at", { ascending: false })
      .order("id")
      .range(from, from + READING_PAGE - 1);
    if (error) return null;
    readings.push(...data.flatMap((row) => toReading(row, row.id) ?? []));
    if (data.length < READING_PAGE) return readings;
  }
}

export async function listBatchesForRecipe(supabase: SupabaseClient, recipeId: string): Promise<BatchSummary[] | null> {
  const { data, error } = await supabase
    .from("batch")
    .select("id, status, brew_date, created_at")
    .eq("recipe_id", recipeId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) return null;
  return data.map((row) => ({ id: row.id, status: row.status, brewDate: row.brew_date, createdAt: row.created_at }));
}

export const FINISHED_LIMIT = 100;

const NOT_ARCHIVED = "body->>archived.is.null,body->>archived.neq.true";

export async function listFinishedBatches(supabase: SupabaseClient): Promise<RecentBatch[] | null> {
  const { data, error } = await supabase
    .from("batch")
    .select("id, brew_date, body")
    .eq("status", "done")
    .or(NOT_ARCHIVED)
    .is("deleted_at", null)
    .order("brew_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(FINISHED_LIMIT);
  if (error) return null;
  return data.flatMap((row) =>
    validateBatchBody(row.body) ? [{ id: row.id, brewDate: row.brew_date, body: row.body, latestGravity: null }] : [],
  );
}

export async function listRecentBatches(supabase: SupabaseClient): Promise<RecentBatches | null> {
  const { data, error } = await supabase
    .from("batch")
    .select("id, brew_date, body")
    .neq("status", "done")
    .or(NOT_ARCHIVED)
    .is("deleted_at", null)
    .order("brew_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(3);
  if (error) return null;
  const rows = data.filter((row) => validateBatchBody(row.body));
  if (rows.length === 0) return { batches: [], readingsLoaded: true };
  const newest = await Promise.all(
    rows.map((row) =>
      supabase
        .from("reading")
        .select("id, measured_at, gravity_sg")
        .eq("batch_id", row.id)
        .not("gravity_sg", "is", null)
        .order("measured_at", { ascending: false })
        .limit(1),
    ),
  );
  return {
    batches: rows.map((row, index) => {
      const found = newest[index]?.data?.[0];
      return {
        id: row.id,
        brewDate: row.brew_date,
        body: row.body,
        latestGravity: found ? (toReading(found, found.id)?.gravitySg ?? null) : null,
      };
    }),
    readingsLoaded: newest.every((result) => !result.error),
  };
}

export async function listArchivedBatches(supabase: SupabaseClient): Promise<ArchivedBatches | null> {
  const { data, error } = await supabase
    .from("batch")
    .select("id, version, brew_date, body")
    .eq("body->>archived", "true")
    .is("deleted_at", null)
    .order("brew_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(FINISHED_LIMIT);
  if (error) return null;
  const rows = data.flatMap((row) => (validateBatchBody(row.body) ? [{ ...row, body: row.body }] : []));
  if (rows.length === 0) return { batches: [], readingsLoaded: true };
  const readings = await supabase
    .from("reading")
    .select("id, batch_id, measured_at, gravity_sg, role")
    .in("batch_id", rows.map((row) => row.id))
    .not("gravity_sg", "is", null)
    .not("role", "is", null);
  const byBatch = new Map<string, Reading[]>();
  for (const row of readings.error ? [] : readings.data) {
    const reading = toReading(row, row.id);
    if (reading) byBatch.set(row.batch_id, [...(byBatch.get(row.batch_id) ?? []), reading]);
  }
  return {
    batches: rows.map((row) => {
      const latest = latestByRole(byBatch.get(row.id) ?? []);
      return {
        id: row.id,
        version: Number(row.version),
        brewDate: row.brew_date,
        body: row.body,
        og: latest.og?.gravitySg ?? null,
        fg: latest.fg?.gravitySg ?? null,
      };
    }),
    readingsLoaded: !readings.error,
  };
}
