import { WATER_IONS, waterPresetById } from "@krausenbrew/catalog";
import { calculateWater, suggestSalts, type IonTargets, type SuggestedSalt, type WaterTargets } from "@krausenbrew/brew-calc";
import { noSalts, type RecipeBody } from "./body";
import type { Numbers } from "./calc";
import { toEngineSource, type WaterProfileBody } from "../water/body";

export type WaterProfileOption = { id: string; name: string; body: WaterProfileBody };

export type WaterOutcome = {
  result: WaterTargets;
  target: WaterTargets | null;
  unsetRows: readonly string[];
};

const ION_ROW = {
  calciumPpm: "calcium",
  magnesiumPpm: "magnesium",
  sodiumPpm: "sodium",
  chloridePpm: "chloride",
  sulfatePpm: "sulfate",
  bicarbonatePpm: "bicarbonate",
} as const;

type Target = { option: WaterProfileOption; unsetRows: readonly string[] };

function unsetRowsOf(unset: ReadonlySet<string>): string[] {
  const rows: string[] = WATER_IONS.filter((ion) => unset.has(ion)).map((ion) => ION_ROW[ion]);
  if (["calciumPpm", "magnesiumPpm", "bicarbonatePpm"].some((ion) => unset.has(ion))) rows.push("ra");
  if (unset.has("sulfatePpm") || unset.has("chloridePpm")) rows.push("so4-cl");
  return rows;
}

function findTarget(profiles: readonly WaterProfileOption[], id: string | null): Target | null {
  const own = find(profiles, id);
  if (own) return { option: own, unsetRows: [] };
  const preset = waterPresetById(id);
  if (!preset) return null;
  const unset = new Set(WATER_IONS.filter((ion) => preset[ion] === null));
  const body = Object.fromEntries(WATER_IONS.map((ion) => [ion, preset[ion] ?? 0])) as WaterProfileOption["body"];
  return { option: { id: preset.id, name: preset.name, body }, unsetRows: unsetRowsOf(unset) };
}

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
  const target = findTarget(profiles, body.water.targetProfileId);
  const volumes = { mashVolumeL: numbers.mashL, spargeVolumeL: numbers.spargeL };
  const result = calculateWater({
    source: toEngineSource(source.body),
    mashSalts: body.water.mashSalts,
    spargeSalts: body.water.spargeSalts,
    ...volumes,
  });
  const targetResult = target
    ? calculateWater({ source: toEngineSource(target.option.body), mashSalts: noSalts(), spargeSalts: noSalts(), ...volumes })
    : null;
  return { result, target: targetResult, unsetRows: target?.unsetRows ?? [] };
}

const MASH_SALTS: SuggestedSalt[] = ["gypsum", "calciumChloride", "epsomSalt", "canningSalt", "bakingSoda"];
const SPARGE_SALTS = MASH_SALTS.filter((salt) => salt !== "bakingSoda");

export function suggestAdditions(
  body: RecipeBody,
  profiles: readonly WaterProfileOption[],
  numbers: Numbers | null,
): Pick<RecipeBody["water"], "mashSalts" | "spargeSalts"> | null {
  const source = find(profiles, body.water.sourceProfileId);
  const target = findTarget(profiles, body.water.targetProfileId);
  if (!source || !target || !numbers) return null;
  const wanted = toEngineSource(target.option.body);
  const unset = target.unsetRows;
  const ions: IonTargets = {};
  for (const [ion, row] of Object.entries(ION_ROW) as [keyof typeof ION_ROW, string][]) {
    if (unset.includes(row)) continue;
    if (ion === "bicarbonatePpm") ions.alkalinityPpmAsCaCO3 = wanted.alkalinityPpmAsCaCO3;
    else ions[ion] = wanted[ion];
  }
  const grams = (volumeL: number, salts: SuggestedSalt[]) =>
    suggestSalts({ source: toEngineSource(source.body), target: ions, volumeL, salts });
  return { mashSalts: grams(numbers.mashL, MASH_SALTS), spargeSalts: grams(numbers.spargeL, SPARGE_SALTS) };
}
