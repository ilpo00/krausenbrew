import type { SupabaseClient } from "@supabase/supabase-js";
import { validateBatchBody, type BatchBody, type BatchStatus } from "./body";
import { toReading, type Reading } from "./reading";

export type LoadedBatch =
  | { status: "found"; version: number; recipeId: string | null; body: BatchBody }
  | { status: "missing" | "failed" };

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

export async function listReadings(supabase: SupabaseClient, batchId: string): Promise<Reading[] | null> {
  const { data, error } = await supabase
    .from("reading")
    .select("id, measured_at, gravity_sg, role")
    .eq("batch_id", batchId)
    .order("measured_at", { ascending: false });
  if (error) return null;
  return data.flatMap((row) => toReading(row, row.id) ?? []);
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
