import type { SupabaseClient } from "@supabase/supabase-js";
import { SCHEMA_VERSION, checkIngredient, validName, type IngredientBody, type Kind } from "./body";
import { checkStyle, type StyleBody } from "./style";

export type OwnIngredient = { id: string; version: number; name: string; kind: Kind; body: IngredientBody };
export type OwnStyle = { id: string; version: number; name: string; body: StyleBody };
export type RowRef = { id: string; version: number };

export type OwnLibrary = { ingredients: OwnIngredient[]; styles: OwnStyle[] };

export type StoreResult<T> = { status: "created"; item: T } | { status: "failed" };
export type UpdateStoreResult<T> = { status: "saved"; item: T } | { status: "stale" } | { status: "failed" };
export type DeleteStoreResult = { status: "deleted" } | { status: "stale" } | { status: "failed" };

type IngredientRow = { id: string; version: number; name: string; kind: string; body: unknown };
type StyleRow = { id: string; version: number; name: string; body: unknown };

export function toIngredient(row: IngredientRow): OwnIngredient | null {
  const checked = checkIngredient(row.kind, row.name, row.body);
  if (!checked.ok || !validName(row.name)) return null;
  return { id: row.id, version: row.version, name: row.name, kind: checked.kind, body: checked.body };
}

export function toStyle(row: StyleRow): OwnStyle | null {
  const checked = checkStyle(row.name, row.body);
  if (!checked.ok || !validName(row.name)) return null;
  return { id: row.id, version: row.version, name: row.name, body: checked.body };
}

export async function listOwn(supabase: SupabaseClient): Promise<OwnLibrary | null> {
  const [ingredients, styles] = await Promise.all([
    supabase
      .from("custom_ingredient")
      .select("id, version, name, kind, body")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase.from("style").select("id, version, name, body").is("deleted_at", null).order("created_at", { ascending: false }),
  ]);
  if (ingredients.error || styles.error) return null;
  return {
    ingredients: (ingredients.data as IngredientRow[]).flatMap((row) => toIngredient(row) ?? []),
    styles: (styles.data as StyleRow[]).flatMap((row) => toStyle(row) ?? []),
  };
}

export async function createIngredient(
  supabase: SupabaseClient,
  input: { name: string; kind: Kind; body: IngredientBody },
): Promise<StoreResult<OwnIngredient>> {
  const { data, error } = await supabase
    .from("custom_ingredient")
    .insert({ id: crypto.randomUUID(), name: input.name, kind: input.kind, schema_version: SCHEMA_VERSION, body: input.body })
    .select("id, version, name, kind, body")
    .single();
  const item = error ? null : toIngredient(data as IngredientRow);
  return item ? { status: "created", item } : { status: "failed" };
}

export async function createStyle(
  supabase: SupabaseClient,
  input: { name: string; body: StyleBody },
): Promise<StoreResult<OwnStyle>> {
  const { data, error } = await supabase
    .from("style")
    .insert({ id: crypto.randomUUID(), name: input.name, schema_version: SCHEMA_VERSION, body: input.body })
    .select("id, version, name, body")
    .single();
  const item = error ? null : toStyle(data as StyleRow);
  return item ? { status: "created", item } : { status: "failed" };
}

function changeRow(
  supabase: SupabaseClient,
  table: "custom_ingredient" | "style",
  { id, version }: RowRef,
  values: Record<string, unknown>,
) {
  return supabase
    .from(table)
    .update({ ...values, version: version + 1, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("version", version)
    .is("deleted_at", null);
}

export async function updateIngredient(
  supabase: SupabaseClient,
  ref: RowRef,
  input: { name: string; body: IngredientBody },
): Promise<UpdateStoreResult<OwnIngredient>> {
  const { data, error } = await changeRow(supabase, "custom_ingredient", ref, { name: input.name, body: input.body })
    .select("id, version, name, kind, body")
    .maybeSingle();
  if (error) return { status: "failed" };
  if (!data) return { status: "stale" };
  const item = toIngredient(data as IngredientRow);
  return item ? { status: "saved", item } : { status: "failed" };
}

export async function updateStyle(
  supabase: SupabaseClient,
  ref: RowRef,
  input: { name: string; body: StyleBody },
): Promise<UpdateStoreResult<OwnStyle>> {
  const { data, error } = await changeRow(supabase, "style", ref, { name: input.name, body: input.body })
    .select("id, version, name, body")
    .maybeSingle();
  if (error) return { status: "failed" };
  if (!data) return { status: "stale" };
  const item = toStyle(data as StyleRow);
  return item ? { status: "saved", item } : { status: "failed" };
}

async function softDelete(supabase: SupabaseClient, table: "custom_ingredient" | "style", ref: RowRef): Promise<DeleteStoreResult> {
  const { data, error } = await changeRow(supabase, table, ref, { deleted_at: new Date().toISOString() })
    .select("id")
    .maybeSingle();
  if (error) return { status: "failed" };
  return data ? { status: "deleted" } : { status: "stale" };
}

export function deleteIngredient(supabase: SupabaseClient, ref: RowRef) {
  return softDelete(supabase, "custom_ingredient", ref);
}

export function deleteStyle(supabase: SupabaseClient, ref: RowRef) {
  return softDelete(supabase, "style", ref);
}
