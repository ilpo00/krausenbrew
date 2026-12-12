import {
  checkIngredientTexts,
  type FieldErrors,
  type IngredientTexts,
  type Kind,
} from "../../lib/library/body";
import type { OwnIngredient } from "../../lib/library/repository";
import type { CreateResult, UpdateResult } from "./actions";

type Sent = CreateResult<OwnIngredient> | UpdateResult<OwnIngredient>;

export type SaveOutcome<R extends Sent = CreateResult<OwnIngredient>> =
  | Exclude<R, { status: "invalid" }>
  | { status: "fixFields"; errors: FieldErrors; order: string[] }
  | { status: "failed" };

export async function saveIngredient<R extends Sent>(
  send: (input: { kind: Kind; name: string; body: Record<string, unknown> }) => Promise<R>,
  kind: Kind,
  name: string,
  texts: IngredientTexts,
  fermentable: boolean,
): Promise<SaveOutcome<R>> {
  const checked = checkIngredientTexts(kind, name, texts, fermentable);
  if (Object.keys(checked.errors).length > 0) {
    return { status: "fixFields", errors: checked.errors, order: checked.order };
  }
  let result: Sent;
  try {
    result = await send({ kind, name, body: checked.body });
  } catch {
    return { status: "failed" };
  }
  if (result.status === "invalid") return { status: "fixFields", errors: result.errors, order: checked.order };
  return result as Exclude<R, { status: "invalid" }>;
}
