import type { SupabaseClient } from "@supabase/supabase-js";
import { SCHEMA_VERSION, validName, validateBody, type WaterProfileBody } from "./body";

export type WaterProfile = { id: string; name: string; version: number; body: WaterProfileBody };

export type SaveResult = { status: "saved"; profile: WaterProfile } | { status: "conflict" } | { status: "failed" };
export type DeleteResult = { status: "deleted" } | { status: "conflict" } | { status: "failed" };

type Row = { id: string; name: string; version: number | string; body: unknown };

const COLUMNS = "id, name, version, body";

export function toProfile(row: Row): WaterProfile | null {
  const checked = validateBody(row.body);
  if (!checked.ok || !validName(row.name)) return null;
  return { id: row.id, name: row.name, version: Number(row.version), body: checked.body };
}

export async function listWaterProfiles(supabase: SupabaseClient): Promise<WaterProfile[] | null> {
  const { data, error } = await supabase
    .from("water_profile")
    .select(COLUMNS)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (error) return null;
  return (data as Row[]).flatMap((row) => toProfile(row) ?? []);
}

export async function createProfile(
  supabase: SupabaseClient,
  input: { id: string; name: string; body: WaterProfileBody },
): Promise<SaveResult> {
  const { data, error } = await supabase
    .from("water_profile")
    .insert({ id: input.id, name: input.name, schema_version: SCHEMA_VERSION, body: input.body })
    .select(COLUMNS)
    .single();
  const profile = error ? null : toProfile(data as Row);
  return profile ? { status: "saved", profile } : { status: "failed" };
}

export async function saveProfile(
  supabase: SupabaseClient,
  current: { id: string; version: number },
  input: { name: string; body: WaterProfileBody },
): Promise<SaveResult> {
  const { data, error } = await supabase
    .from("water_profile")
    .update({ name: input.name, body: input.body, version: current.version + 1, updated_at: new Date().toISOString() })
    .eq("id", current.id)
    .eq("version", current.version)
    .is("deleted_at", null)
    .select(COLUMNS);
  if (error) return { status: "failed" };
  if (data.length === 0) return { status: "conflict" };
  const profile = toProfile(data[0] as Row);
  return profile ? { status: "saved", profile } : { status: "failed" };
}

export async function deleteProfile(
  supabase: SupabaseClient,
  current: { id: string; version: number },
): Promise<DeleteResult> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("water_profile")
    .update({ deleted_at: now, version: current.version + 1, updated_at: now })
    .eq("id", current.id)
    .eq("version", current.version)
    .is("deleted_at", null)
    .select("id");
  if (error) return { status: "failed" };
  return data.length === 0 ? { status: "conflict" } : { status: "deleted" };
}
