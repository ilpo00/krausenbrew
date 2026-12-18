import { MISC_AMOUNT_MAX, type RecipeBody } from "./body";
import { roundHopG, roundKg, roundMisc } from "../batch/format";
import { LIMITS } from "./fields";

export function scaleBodyToBatch(body: RecipeBody, newBatchSizeL: number): RecipeBody {
  const factor = newBatchSizeL / body.batchSizeL;
  const scaled = (amount: number, max: number, round: (value: number) => number) => Math.min(round(amount * factor), max);
  return {
    ...body,
    batchSizeL: newBatchSizeL,
    fermentables: body.fermentables.map((line) => ({ ...line, massKg: scaled(line.massKg, LIMITS.massKg.max, roundKg) })),
    hops: body.hops.map((line) => ({ ...line, massG: scaled(line.massG, LIMITS.massG.max, roundHopG) })),
    ...(body.misc && { misc: body.misc.map((line) => ({ ...line, amount: scaled(line.amount, MISC_AMOUNT_MAX, roundMisc) })) }),
  };
}
