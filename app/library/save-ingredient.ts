import {
  checkIngredientTexts,
  type FieldErrors,
  type IngredientTexts,
  type Kind,
} from "../../lib/library/body";
import type { OwnIngredient } from "../../lib/library/repository";
import type { CreateResult } from "./actions";

export type SaveOutcome =
  | { status: "created"; item: OwnIngredient }
  | { status: "fixFields"; errors: FieldErrors; order: string[] }
  | { status: "failed" };

export async function saveIngredient(
  create: (input: unknown) => Promise<CreateResult<OwnIngredient>>,
  kind: Kind,
  name: string,
  texts: IngredientTexts,
  fermentable: boolean,
): Promise<SaveOutcome> {
  const checked = checkIngredientTexts(kind, name, texts, fermentable);
  if (Object.keys(checked.errors).length > 0) {
    return { status: "fixFields", errors: checked.errors, order: checked.order };
  }
  let result: CreateResult<OwnIngredient>;
  try {
    result = await create({ kind, name, body: checked.body });
  } catch {
    return { status: "failed" };
  }
  if (result.status === "invalid") return { status: "fixFields", errors: result.errors, order: checked.order };
  return result;
}
