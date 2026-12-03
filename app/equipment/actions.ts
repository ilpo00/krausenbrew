"use server";

import type { VolumeResult } from "@krausenbrew/brew-calc";
import { validateBody, type EquipmentBody, type FieldErrors } from "../../lib/equipment/body";
import { previewVolumes } from "../../lib/equipment/preview";
import { saveProfile } from "../../lib/equipment/repository";
import { createClient } from "../../lib/supabase/server";

export type SaveEquipmentResult =
  | { status: "saved"; version: number; body: EquipmentBody; volumes: VolumeResult }
  | { status: "invalid"; errors: FieldErrors }
  | { status: "conflict" }
  | { status: "failed" };

export async function saveEquipment(id: string, version: number, input: unknown): Promise<SaveEquipmentResult> {
  const checked = validateBody(input);
  if (!checked.ok) return { status: "invalid", errors: checked.errors };
  if (typeof id !== "string" || !Number.isInteger(version)) return { status: "failed" };

  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) return { status: "failed" };

  const result = await saveProfile(supabase, { id, version }, checked.body);
  if (result.status !== "saved") return result;
  return {
    status: "saved",
    version: result.profile.version,
    body: result.profile.body,
    volumes: previewVolumes(result.profile.body),
  };
}
