import type { CatalogItem } from "@krausenbrew/catalog";
import type { Outbox } from "../outbox/outbox";
import { newRecipeBody, SCHEMA_VERSION, TABLE, type FermentableLine, type HopLine, type RecipeBody, type YeastLine } from "./body";
import { roundHopG, roundKg } from "../batch/format";
import { newLine } from "./edit";

export function ingredientToBody(item: CatalogItem): RecipeBody {
  const body = newRecipeBody(`${item.name} recipe`);
  if (item.type === "fermentable") {
    const line = newLine(item, "f-1", body.boilTimeMin) as FermentableLine;
    return { ...body, fermentables: [{ ...line, massKg: roundKg(item.category === "base malt" ? 4 : 0.25) }] };
  }
  if (item.type === "hop") {
    const line = newLine(item, "h-1", body.boilTimeMin) as HopLine;
    return { ...body, hops: [{ ...line, massG: roundHopG(25) }] };
  }
  return { ...body, yeasts: [newLine(item, "y-1", body.boilTimeMin) as YeastLine] };
}

export async function startFromIngredient(outbox: Pick<Outbox, "create" | "insertRow"> | null, item: CatalogItem): Promise<string> {
  if (!outbox) throw new Error("not connected");
  const id = crypto.randomUUID();
  await outbox.create(TABLE, id, SCHEMA_VERSION, ingredientToBody(item));
  if (item.type === "yeast") return id;
  await outbox
    .insertRow(
      "client_event",
      crypto.randomUUID(),
      {
        kind: "ingredient_started",
        subject_table: TABLE,
        subject_id: id,
        payload: { kind: item.type === "hop" ? "hop" : "malt", id: item.id },
        occurred_at: new Date().toISOString(),
      },
      { table: TABLE, id },
    )
    .catch(() => undefined);
  return id;
}
