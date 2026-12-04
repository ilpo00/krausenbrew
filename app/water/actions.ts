"use server";

import { validName, validateBody, type FieldErrors } from "../../lib/water/body";
import { createProfile, deleteProfile, saveProfile, type WaterProfile } from "../../lib/water/repository";
import { createClient } from "../../lib/supabase/server";

export type SaveWaterResult =
  | { status: "saved"; profile: WaterProfile }
  | { status: "invalid"; errors: FieldErrors; nameInvalid: boolean }
  | { status: "conflict" }
  | { status: "failed" };

export type DeleteWaterResult = { status: "deleted" } | { status: "conflict" } | { status: "failed" };

async function signedIn() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  return supabase && user ? supabase : null;
}

export async function saveWaterProfile(id: string, version: number | null, input: unknown): Promise<SaveWaterResult> {
  const source = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const checked = validateBody(source.body);
  const nameInvalid = !validName(source.name);
  if (nameInvalid || !checked.ok) return { status: "invalid", errors: checked.ok ? {} : checked.errors, nameInvalid };
  if (typeof id !== "string" || (version !== null && !Number.isInteger(version))) return { status: "failed" };

  const supabase = await signedIn();
  if (!supabase) return { status: "failed" };
  const name = (source.name as string).trim();
  return version === null
    ? createProfile(supabase, { id, name, body: checked.body })
    : saveProfile(supabase, { id, version }, { name, body: checked.body });
}

export async function deleteWaterProfile(id: string, version: number): Promise<DeleteWaterResult> {
  if (typeof id !== "string" || !Number.isInteger(version)) return { status: "failed" };
  const supabase = await signedIn();
  if (!supabase) return { status: "failed" };
  return deleteProfile(supabase, { id, version });
}
