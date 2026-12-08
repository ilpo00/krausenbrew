import type { Starter } from "@krausenbrew/catalog";
import type { Outbox } from "../outbox/outbox";
import { SCHEMA_VERSION, TABLE } from "./body";
import { starterToBody } from "./starter";

export async function copyStarter(outbox: Pick<Outbox, "create" | "insertRow"> | null, starter: Starter): Promise<string> {
  if (!outbox) throw new Error("not connected");
  const id = crypto.randomUUID();
  await outbox.create(TABLE, id, SCHEMA_VERSION, starterToBody(starter));
  await outbox.insertRow(
    "client_event",
    crypto.randomUUID(),
    { kind: "starter_copied", subject_table: TABLE, subject_id: id, payload: { slug: starter.slug }, occurred_at: new Date().toISOString() },
    { table: TABLE, id },
  );
  return id;
}
