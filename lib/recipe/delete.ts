import type { SupabaseClient } from "@supabase/supabase-js";
import { listBatchesForRecipe } from "../batch/repository";
import { REQUEST_TIMEOUT_MS } from "../outbox/outbox";

async function withTimeout<T>(work: (signal: AbortSignal) => PromiseLike<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("timeout"));
    }, REQUEST_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function deleteRecipe(supabase: SupabaseClient, id: string): Promise<boolean> {
  try {
    const { data, error } = await withTimeout((signal) => supabase.rpc("delete_recipe", { p_id: id }).abortSignal(signal));
    return !error && (data as { status?: string } | null)?.status === "ok";
  } catch {
    return false;
  }
}

export async function listBatchIds(supabase: SupabaseClient, recipeId: string): Promise<string[] | null> {
  try {
    const batches = await withTimeout(() => listBatchesForRecipe(supabase, recipeId));
    return batches?.map((batch) => batch.id) ?? null;
  } catch {
    return null;
  }
}
