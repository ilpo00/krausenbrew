import { roundWholeG } from "../batch/format";
import { DRY_HOP_GUIDANCE } from "../recipe-gen/dry-hop";
import { styleFamily, type StyleFamily } from "../recipe-gen/selections";
import type { HopLine } from "./body";

export type DryHopFamilyId = Exclude<StyleFamily["id"], "unrecognised">;
export type DryHopSummary = { totalG: number; range: { family: DryHopFamilyId; minG: number; maxG: number } | null };

export function dryHopSummary(hops: readonly HopLine[], batchSizeL: number, styleName?: string): DryHopSummary | null {
  const dry = hops.filter((line) => line.use === "dryHop");
  if (dry.length === 0) return null;
  const totalG = dry.reduce((sum, line) => sum + line.massG, 0);
  const { id, dryHopFamily } = styleFamily(styleName ?? "");
  if (id === "unrecognised") return { totalG, range: null };
  const { minGPerL, maxGPerL } = DRY_HOP_GUIDANCE.find((family) => family.id === dryHopFamily)!;
  return { totalG, range: { family: id, minG: roundWholeG(minGPerL * batchSizeL), maxG: roundWholeG(maxGPerL * batchSizeL) } };
}
