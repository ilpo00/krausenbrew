import { describe, expect, it } from "vitest";
import { WATER_SNAPSHOTS_MATCHED } from "../../../../lib/home/proof";
import { calculateRecipe, calculateWater, type SaltGrams } from "../../src/index";
import probe from "../../../../docs/phase-2/fixtures/gf-probe-water.json";
import { userRecipes } from "../adapters/fixtures";
import { toEquipment, toRecipe } from "../adapters/grainfather";

interface GfSalts {
  gypsum: number;
  epsomSalt: number;
  calciumChloride: number;
  bakingSoda: number;
  calciumHydroxide: number;
  canningSalt: number;
}

interface GfRange {
  calcium: number;
  magnesium: number;
  alkalinity: number;
  sulfate: number;
  chloride: number;
  sodium: number;
  adjustedResidualAlkalinity: number;
  adjustedSulfateToChlorideRatio: number;
}

interface GfWater {
  sourceWaterProfile: {
    calcium: number;
    magnesium: number;
    alkalinity: number;
    sulfate: number;
    chloride: number;
    sodium: number;
  };
  saltAdditions: { mash: GfSalts; sparge: GfSalts };
  rangeMeter: { mash: GfRange; sparge: GfRange };
}

const STALE = 1285904;
const TOLERANCE = 0.01 + 1e-9;

function salts(s: GfSalts): SaltGrams {
  return {
    gypsum: s.gypsum,
    calciumChloride: s.calciumChloride,
    epsomSalt: s.epsomSalt,
    canningSalt: s.canningSalt,
    bakingSoda: s.bakingSoda,
    slakedLime: s.calciumHydroxide,
  };
}

const withWater = userRecipes().filter((r) => "water_calculator" in r && r.water_calculator);

function mismatches(id: number): string[] {
  const r = withWater.find((x) => x.id === id)!;
  const w = (r as unknown as { water_calculator: GfWater }).water_calculator;
  const { volumes } = calculateRecipe(toRecipe(r), toEquipment(r));
  const p = w.sourceWaterProfile;
  const got = calculateWater({
    source: {
      calciumPpm: p.calcium,
      magnesiumPpm: p.magnesium,
      sodiumPpm: p.sodium,
      chloridePpm: p.chloride,
      sulfatePpm: p.sulfate,
      alkalinityPpmAsCaCO3: p.alkalinity,
    },
    mashSalts: salts(w.saltAdditions.mash),
    spargeSalts: salts(w.saltAdditions.sparge),
    mashVolumeL: volumes.mashL,
    spargeVolumeL: volumes.spargeL,
  });
  const out: string[] = [];
  for (const t of ["mash", "sparge"] as const) {
    const e = w.rangeMeter[t];
    const g = got[t];
    const pairs: [string, number, number][] = [
      ["calcium", g.calciumPpm, e.calcium],
      ["magnesium", g.magnesiumPpm, e.magnesium],
      ["alkalinity", g.alkalinityPpmAsCaCO3, e.alkalinity],
      ["sulfate", g.sulfatePpm, e.sulfate],
      ["chloride", g.chloridePpm, e.chloride],
      ["sodium", g.sodiumPpm, e.sodium],
      ["RA", g.residualAlkalinityPpmAsCaCO3, e.adjustedResidualAlkalinity],
      ["SO4:Cl", g.sulfateToChlorideRatio, e.adjustedSulfateToChlorideRatio],
    ];
    for (const [name, a, b] of pairs) {
      if (!(Math.abs(a - b) <= TOLERANCE)) out.push(`${id} ${t} ${name}: got ${a}, expected ${b}`);
    }
  }
  return out;
}

describe("water calculator snapshots", () => {
  const ids = withWater.map((r) => r.id);
  const checked = ids.filter((id) => id !== STALE);

  it("finds the 9 recipes with a water calculator", () => {
    expect(ids).toHaveLength(9);
  });

  it.each(checked)("recipe %i matches the stored snapshot", (id) => {
    expect(mismatches(id)).toEqual([]);
  });

  it.skip(`recipe ${STALE} (stale snapshot: volumes and acid entry do not match the current recipe)`, () => {});

  it("reports the count", () => {
    const passed = checked.filter((id) => mismatches(id).length === 0).length;
    console.log(`water: ${passed}/${checked.length} (${ids.length - checked.length} excluded)`);
    expect(passed).toBe(checked.length);
    expect(checked).toHaveLength(WATER_SNAPSHOTS_MATCHED);
  });
});

describe("water calculator readings with baking soda and no acid", () => {
  const { source, mashL, spargeL, readings } = probe.unsaved_readings;
  const HALF_DISPLAY_STEP = { ppm: 0.05 + TOLERANCE, ratio: 0.005 + TOLERANCE };

  it.each(readings)("$name matches the displayed values", (reading) => {
    const got = calculateWater({
      source: {
        calciumPpm: source.calcium,
        magnesiumPpm: source.magnesium,
        sodiumPpm: source.sodium,
        chloridePpm: source.chloride,
        sulfatePpm: source.sulfate,
        alkalinityPpmAsCaCO3: source.alkalinity,
      },
      mashSalts: { epsomSalt: 0, canningSalt: 0, slakedLime: 0, ...reading.mashSalts },
      spargeSalts: { epsomSalt: 0, canningSalt: 0, slakedLime: 0, ...reading.spargeSalts },
      mashVolumeL: mashL,
      spargeVolumeL: spargeL,
    });
    for (const stage of ["mash", "sparge"] as const) {
      const g = got[stage];
      const e = reading[stage];
      const pairs: [string, number, number, number][] = [
        ["calcium", g.calciumPpm, e.calcium, HALF_DISPLAY_STEP.ppm],
        ["magnesium", g.magnesiumPpm, e.magnesium, HALF_DISPLAY_STEP.ppm],
        ["alkalinity", g.alkalinityPpmAsCaCO3, e.alkalinity, HALF_DISPLAY_STEP.ppm],
        ["sulfate", g.sulfatePpm, e.sulfate, HALF_DISPLAY_STEP.ppm],
        ["chloride", g.chloridePpm, e.chloride, HALF_DISPLAY_STEP.ppm],
        ["sodium", g.sodiumPpm, e.sodium, HALF_DISPLAY_STEP.ppm],
        ["RA", g.residualAlkalinityPpmAsCaCO3, e.residualAlkalinity, HALF_DISPLAY_STEP.ppm],
        ["SO4:Cl", g.sulfateToChlorideRatio, e.sulfateToChloride, HALF_DISPLAY_STEP.ratio],
      ];
      for (const [name, a, b, tolerance] of pairs) {
        expect(Math.abs(a - b), `${stage} ${name}: got ${a}, shown ${b}`).toBeLessThanOrEqual(tolerance);
      }
    }
  });
});
