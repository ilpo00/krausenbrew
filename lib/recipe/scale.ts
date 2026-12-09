import { MISC_AMOUNT_MAX, type RecipeBody } from "./body";
import { LIMITS } from "./fields";

export function scaleBodyToBatch(body: RecipeBody, newBatchSizeL: number): RecipeBody {
  const factor = newBatchSizeL / body.batchSizeL;
  const scaled = (amount: number, max: number) => Math.min(amount * factor, max);
  return {
    ...body,
    batchSizeL: newBatchSizeL,
    fermentables: body.fermentables.map((line) => ({ ...line, massKg: scaled(line.massKg, LIMITS.massKg.max) })),
    hops: body.hops.map((line) => ({ ...line, massG: scaled(line.massG, LIMITS.massG.max) })),
    ...(body.misc && { misc: body.misc.map((line) => ({ ...line, amount: scaled(line.amount, MISC_AMOUNT_MAX) })) }),
  };
}
