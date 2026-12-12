"use server";

import { checkIngredient, type FieldErrors } from "../../lib/library/body";
import {
  createIngredient,
  createStyle,
  deleteIngredient,
  deleteStyle,
  updateIngredient,
  updateStyle,
  type DeleteStoreResult,
  type OwnIngredient,
  type OwnStyle,
  type RowRef,
  type UpdateStoreResult,
} from "../../lib/library/repository";
import { checkStyle } from "../../lib/library/style";
import { createClient } from "../../lib/supabase/server";

export type CreateResult<T> =
  | { status: "created"; item: T }
  | { status: "invalid"; errors: FieldErrors }
  | { status: "failed" };

export type UpdateResult<T> = UpdateStoreResult<T> | { status: "invalid"; errors: FieldErrors };

function rowRef(source: Record<string, unknown>): RowRef | null {
  const { id, version } = source;
  return typeof id === "string" && typeof version === "number" && Number.isSafeInteger(version) ? { id, version } : null;
}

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

export async function updateCustomIngredient(input: unknown): Promise<UpdateResult<OwnIngredient>> {
  const source = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const checked = checkIngredient(source.kind, source.name, source.body);
  if (!checked.ok) return { status: "invalid", errors: checked.errors };

  const ref = rowRef(source);
  const supabase = await signedIn();
  if (!ref || !supabase) return { status: "failed" };
  return updateIngredient(supabase, ref, checked);
}

export async function updateCustomStyle(input: unknown): Promise<UpdateResult<OwnStyle>> {
  const source = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const checked = checkStyle(source.name, source.body);
  if (!checked.ok) return { status: "invalid", errors: checked.errors };

  const ref = rowRef(source);
  const supabase = await signedIn();
  if (!ref || !supabase) return { status: "failed" };
  return updateStyle(supabase, ref, checked);
}

export async function deleteCustomIngredient(input: unknown): Promise<DeleteStoreResult> {
  const ref = rowRef(typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {});
  const supabase = await signedIn();
  if (!ref || !supabase) return { status: "failed" };
  return deleteIngredient(supabase, ref);
}

export async function deleteCustomStyle(input: unknown): Promise<DeleteStoreResult> {
  const ref = rowRef(typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {});
  const supabase = await signedIn();
  if (!ref || !supabase) return { status: "failed" };
  return deleteStyle(supabase, ref);
}
