"use server";

import { checkIngredient, type FieldErrors } from "../../lib/library/body";
import {
  createIngredient,
  createStyle,
  type OwnIngredient,
  type OwnStyle,
} from "../../lib/library/repository";
import { checkStyle } from "../../lib/library/style";
import { createClient } from "../../lib/supabase/server";

export type CreateResult<T> =
  | { status: "created"; item: T }
  | { status: "invalid"; errors: FieldErrors }
  | { status: "failed" };

async function signedIn() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  return supabase && user ? supabase : null;
}

export async function createCustomIngredient(input: unknown): Promise<CreateResult<OwnIngredient>> {
  const source = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const checked = checkIngredient(source.kind, source.name, source.body);
  if (!checked.ok) return { status: "invalid", errors: checked.errors };

  const supabase = await signedIn();
  if (!supabase) return { status: "failed" };
  return createIngredient(supabase, checked);
}

export async function createCustomStyle(input: unknown): Promise<CreateResult<OwnStyle>> {
  const source = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const checked = checkStyle(source.name, source.body);
  if (!checked.ok) return { status: "invalid", errors: checked.errors };

  const supabase = await signedIn();
  if (!supabase) return { status: "failed" };
  return createStyle(supabase, checked);
}
