import type { Outbox } from "../outbox/outbox";
import { TABLE } from "../recipe/body";

export async function recordHomeContinue(outbox: Pick<Outbox, "insertRow"> | null, recipeId: string): Promise<void> {
  if (!outbox) return;
  await outbox
    .insertRow(
      "client_event",
      crypto.randomUUID(),
      { kind: "home_continue", subject_table: TABLE, subject_id: recipeId, payload: { target: "recipe" }, occurred_at: new Date().toISOString() },
      null,
    )
    .catch(() => undefined);
}
