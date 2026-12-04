import { calculateWater, type WaterTargets } from "@krausenbrew/brew-calc";
import { noSalts, type RecipeBody } from "./body";
import type { Numbers } from "./calc";
import { toEngineSource, type WaterProfileBody } from "../water/body";

export type WaterProfileOption = { id: string; name: string; body: WaterProfileBody };

export type WaterOutcome = {
  result: WaterTargets;
  target: WaterTargets | null;
};

function find(profiles: readonly WaterProfileOption[], id: string | null): WaterProfileOption | null {
  return id === null ? null : (profiles.find((profile) => profile.id === id) ?? null);
}

export function computeWater(
  body: RecipeBody,
  profiles: readonly WaterProfileOption[],
  numbers: Numbers | null,
): WaterOutcome | null {
  const source = find(profiles, body.water.sourceProfileId);
  if (!source || !numbers) return null;
  const target = find(profiles, body.water.targetProfileId);
  const volumes = { mashVolumeL: numbers.mashL, spargeVolumeL: numbers.spargeL };
  const result = calculateWater({
    source: toEngineSource(source.body),
    mashSalts: body.water.mashSalts,
    spargeSalts: body.water.spargeSalts,
    ...volumes,
  });
  const targetResult = target
    ? calculateWater({ source: toEngineSource(target.body), mashSalts: noSalts(), spargeSalts: noSalts(), ...volumes })
    : null;
  return { result, target: targetResult };
}
