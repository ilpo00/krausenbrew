import type { SupabaseClient } from "@supabase/supabase-js";
import { validateBody, validName, type EquipmentBody } from "../equipment/body";
import { loadOrCreateProfile } from "../equipment/repository";
import type { OwnLibrary } from "../library/repository";
import { validateRecipeBody, withWater, type RecipeBody } from "./body";

export type RecipeSummary = { id: string; name: string; updatedAt: string; styleName: string | null; body: RecipeBody | null };
export type EquipmentOption = { id: string; name: string; body: EquipmentBody };
export type LoadedRecipe = { status: "found"; version: number; body: RecipeBody } | { status: "missing" | "failed" };
export type LatestRecipe =
  | { status: "found"; id: string; version: number; name: string; styleId: string | null; body: RecipeBody }
  | { status: "none" }
  | { status: "failed" };

export async function loadRecipe(supabase: SupabaseClient, id: string): Promise<LoadedRecipe> {
  const { data, error } = await supabase
    .from("recipe")
    .select("version, body")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) return { status: "failed" };
  if (!data) return { status: "missing" };
  return validateRecipeBody(data.body) ? { status: "found", version: Number(data.version), body: withWater(data.body) } : { status: "failed" };
}

export async function loadLatestRecipe(supabase: SupabaseClient): Promise<LatestRecipe> {
  const { data, error } = await supabase
    .from("recipe")
    .select("id, version, name, style_id, body")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return { status: "failed" };
  if (!data) return { status: "none" };
  if (!validateRecipeBody(data.body)) return { status: "failed" };
  return { status: "found", id: data.id, version: Number(data.version), name: data.name, styleId: data.style_id, body: withWater(data.body) };
}

export async function loadConflictRevision(supabase: SupabaseClient, id: string): Promise<{ version: number; body: unknown } | null> {
  const { data, error } = await supabase
    .from("document_revision")
    .select("version, body")
    .eq("subject_table", "recipe")
    .eq("subject_id", id)
    .eq("reason", "conflict_overwritten")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return error || !data ? null : { version: Number(data.version), body: data.body };
}

export async function listRecipes(supabase: SupabaseClient, library: OwnLibrary | null): Promise<RecipeSummary[] | null> {
  const { data, error } = await supabase
    .from("recipe")
    .select("id, name, updated_at, style_id, body")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });
  if (error) return null;
  const styleNames = new Map((library?.styles ?? []).map((style) => [style.id, style.name]));
  return data.map((row) => ({
    id: row.id,
    name: row.name,
    updatedAt: row.updated_at,
    styleName: row.style_id ? (styleNames.get(row.style_id) ?? null) : null,
    body: validateRecipeBody(row.body) ? withWater(row.body) : null,
  }));
}

export async function listEquipment(supabase: SupabaseClient): Promise<EquipmentOption[] | null> {
  const { data, error } = await supabase
    .from("equipment_profile")
    .select("id, name, body")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (error) return null;
  return data.flatMap((row) => {
    const checked = validateBody(row.body);
    return checked.ok && validName(row.name) ? [{ id: row.id, name: row.name, body: checked.body }] : [];
  });
}

export async function listEquipmentOrCreate(supabase: SupabaseClient): Promise<EquipmentOption[] | null> {
  const listed = await listEquipment(supabase);
  if (listed === null || listed.length > 0) return listed;
  const created = await loadOrCreateProfile(supabase);
  return created ? [{ id: created.id, name: created.name, body: created.body }] : [];
}
