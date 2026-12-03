import type { SupabaseClient } from "@supabase/supabase-js";
import { SCHEMA_VERSION, validateBody, type EquipmentBody } from "./body";
import { PRESET, PRESET_KEY, PRESET_NAME } from "./preset";

export type StoredProfile = { id: string; version: number; body: EquipmentBody };

export type SaveResult = { status: "saved"; profile: StoredProfile } | { status: "conflict" } | { status: "failed" };

type Row = { id: string; version: number | string; body: unknown };

function toProfile(row: Row): StoredProfile | null {
  const checked = validateBody(row.body);
  return checked.ok ? { id: row.id, version: Number(row.version), body: checked.body } : null;
}

export async function loadOrCreateProfile(supabase: SupabaseClient): Promise<StoredProfile | null> {
  const found = await supabase
    .from("equipment_profile")
    .select("id, version, body")
    .is("deleted_at", null)
    .order("created_at", { ascending: true })
    .limit(1);
  if (found.error) return null;
  if (found.data.length > 0) return toProfile(found.data[0]);

  const created = await supabase
    .from("equipment_profile")
    .insert({
      id: crypto.randomUUID(),
      name: PRESET_NAME,
      preset_key: PRESET_KEY,
      schema_version: SCHEMA_VERSION,
      body: PRESET,
    })
    .select("id, version, body")
    .single();
  return created.error ? null : toProfile(created.data);
}

export async function saveProfile(
  supabase: SupabaseClient,
  current: { id: string; version: number },
  body: EquipmentBody,
): Promise<SaveResult> {
  const { data, error } = await supabase
    .from("equipment_profile")
    .update({ body, version: current.version + 1, updated_at: new Date().toISOString() })
    .eq("id", current.id)
    .eq("version", current.version)
    .is("deleted_at", null)
    .select("id, version, body");
  if (error) return { status: "failed" };
  if (data.length === 0) return { status: "conflict" };
  const profile = toProfile(data[0]);
  return profile ? { status: "saved", profile } : { status: "failed" };
}
