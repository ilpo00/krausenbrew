import type { SupabaseClient } from "@supabase/supabase-js";
import { SCHEMA_VERSION, checkIngredient, validName, type IngredientBody, type Kind } from "./body";
import { checkStyle, type StyleBody } from "./style";

export type OwnIngredient = { id: string; name: string; kind: Kind; body: IngredientBody };
export type OwnStyle = { id: string; name: string; body: StyleBody };

export type OwnLibrary = { ingredients: OwnIngredient[]; styles: OwnStyle[] };

export type StoreResult<T> = { status: "created"; item: T } | { status: "failed" };

type IngredientRow = { id: string; name: string; kind: string; body: unknown };
type StyleRow = { id: string; name: string; body: unknown };

export function toIngredient(row: IngredientRow): OwnIngredient | null {
  const checked = checkIngredient(row.kind, row.name, row.body);
  if (!checked.ok || !validName(row.name)) return null;
  return { id: row.id, name: row.name, kind: checked.kind, body: checked.body };
}

export function toStyle(row: StyleRow): OwnStyle | null {
  const checked = checkStyle(row.name, row.body);
  if (!checked.ok || !validName(row.name)) return null;
  return { id: row.id, name: row.name, body: checked.body };
}

export async function listOwn(supabase: SupabaseClient): Promise<OwnLibrary | null> {
  const [ingredients, styles] = await Promise.all([
    supabase
      .from("custom_ingredient")
      .select("id, name, kind, body")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    supabase.from("style").select("id, name, body").is("deleted_at", null).order("created_at", { ascending: false }),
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
    .select("id, name, kind, body")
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
    .select("id, name, body")
    .single();
  const item = error ? null : toStyle(data as StyleRow);
  return item ? { status: "created", item } : { status: "failed" };
}
