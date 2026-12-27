import type { Outbox } from "../../../lib/outbox/outbox";
import { SCHEMA_VERSION, TABLE } from "../../../lib/recipe/body";
import type { LoadedRecipe } from "../../../lib/recipe/repository";

export type OpenResult = { status: "cancelled" | "missing" | "failed" } | { status: "ready"; body: unknown };

export async function openRecipe(
  outbox: Pick<Outbox, "open">,
  recipeId: string,
  load: () => Promise<LoadedRecipe>,
  cancelled: () => boolean,
): Promise<OpenResult> {
  const loaded = await load();
  if (cancelled()) return { status: "cancelled" };
  const source = loaded.status === "found" ? { version: loaded.version, body: loaded.body } : null;
  const opened = await outbox.open(TABLE, recipeId, SCHEMA_VERSION, source);
  if (cancelled()) return { status: "cancelled" };
  if (!opened) return { status: loaded.status === "failed" ? "failed" : "missing" };
  return { status: "ready", body: opened.body };
}
