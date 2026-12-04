import type { Outbox } from "../../../lib/outbox/outbox";
import { SCHEMA_VERSION, TABLE, type RecipeBody } from "../../../lib/recipe/body";
import type { LoadedRecipe } from "../../../lib/recipe/repository";

export type ServerRow = { version: number; body: RecipeBody } | null;
export type OpenResult = { status: "cancelled" | "missing" | "failed" } | { status: "ready"; body: unknown };

export async function openRecipe(
  outbox: Pick<Outbox, "open">,
  recipeId: string,
  server: ServerRow,
  fresh: (() => Promise<LoadedRecipe>) | null,
  cancelled: () => boolean,
): Promise<OpenResult> {
  let source = server;
  let loadFailed = false;
  if (fresh) {
    const loaded = await fresh();
    if (cancelled()) return { status: "cancelled" };
    source = loaded.status === "found" ? { version: loaded.version, body: loaded.body } : null;
    loadFailed = loaded.status === "failed";
  }
  const opened = await outbox.open(TABLE, recipeId, SCHEMA_VERSION, source);
  if (cancelled()) return { status: "cancelled" };
  if (!opened) return { status: loadFailed ? "failed" : "missing" };
  return { status: "ready", body: opened.body };
}
