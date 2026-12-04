import { describe, expect, it } from "vitest";
import {
  CALIBRATED_FRACTIONS,
  alkalinityToBicarbonate,
  bicarbonateToAlkalinity,
  SALT_FRACTIONS,
  calculateWater,
  type SaltGrams,
  type SourceWaterProfile,
  type WaterInput,
  type WaterResult,
} from "../../src/index";

const NONE: SaltGrams = {
  gypsum: 0,
  calciumChloride: 0,
  epsomSalt: 0,
  canningSalt: 0,
  bakingSoda: 0,
  slakedLime: 0,
};

const RO: SourceWaterProfile = {
  calciumPpm: 0,
  magnesiumPpm: 0,
  sodiumPpm: 0,
  chloridePpm: 0,
  sulfatePpm: 0,
  alkalinityPpmAsCaCO3: 0,
};

function mash(salts: Partial<SaltGrams>, form?: "dihydrate" | "anhydrous", source = RO): WaterResult {
  return calculateWater({
    source,
    mashSalts: { ...NONE, ...salts },
    spargeSalts: NONE,
    mashVolumeL: 10,
    spargeVolumeL: 10,
    calciumChlorideForm: form,
  }).mash;
}

describe("salt ion arithmetic, 1 g in 10 L of ion-free water", () => {
  it("gypsum adds calcium and sulfate", () => {
    const r = mash({ gypsum: 1 });
    expect(r.calciumPpm).toBeCloseTo(23.28, 1);
    expect(r.sulfatePpm).toBeCloseTo(55.57, 2);
    expect(r.chloridePpm).toBe(0);
  });

  it("calcium chloride dihydrate adds calcium and chloride", () => {
    const r = mash({ calciumChloride: 1 });
    expect(r.calciumPpm).toBeCloseTo(27.26, 1);
    expect(r.chloridePpm).toBeCloseTo(48.23, 1);
  });

  it("epsom salt adds magnesium and sulfate", () => {
    const r = mash({ epsomSalt: 1 });
    expect(r.magnesiumPpm).toBeCloseTo(9.86, 1);
    expect(r.sulfatePpm).toBeCloseTo(38.97, 1);
  });

  it("canning salt adds sodium and chloride (stoichiometry only)", () => {
    const r = mash({ canningSalt: 1 });
    expect(r.sodiumPpm).toBeCloseTo(39.34, 1);
    expect(r.chloridePpm).toBeCloseTo(60.66, 1);
  });

  it("baking soda adds sodium and alkalinity", () => {
    const r = mash({ bakingSoda: 1 });
    expect(r.sodiumPpm).toBeCloseTo(27.37, 1);
    expect(r.alkalinityPpmAsCaCO3).toBeCloseTo(58.92, 1);
    expect(r.bicarbonatePpm).toBeCloseTo(58.92 * 1.22, 1);
  });

  it("slaked lime adds calcium and alkalinity (stoichiometry only)", () => {
    const r = mash({ slakedLime: 1 });
    expect(r.calciumPpm).toBeCloseTo(54.09, 1);
    expect(r.alkalinityPpmAsCaCO3).toBeCloseTo(135.07, 1);
  });

  it("anhydrous calcium chloride gives more calcium and chloride per gram than dihydrate", () => {
    const wet = mash({ calciumChloride: 1 }, "dihydrate");
    const dry = mash({ calciumChloride: 1 }, "anhydrous");
    expect(dry.calciumPpm).toBeGreaterThan(wet.calciumPpm);
    expect(dry.chloridePpm).toBeGreaterThan(wet.chloridePpm);
    expect(mash({ calciumChloride: 1 }).calciumPpm).toBe(wet.calciumPpm);
  });
});

describe("derived quantities", () => {
  it("residual alkalinity and SO4:Cl follow the catalogue formulas", () => {
    const r = mash({ gypsum: 1, calciumChloride: 1 }, undefined, { ...RO, alkalinityPpmAsCaCO3: 100 });
    expect(r.residualAlkalinityPpmAsCaCO3).toBeCloseTo(100 - r.calciumPpm / 1.4, 9);
    expect(r.sulfateToChlorideRatio).toBeCloseTo(r.sulfatePpm / r.chloridePpm, 9);
  });

  it("raUnverified is true with baking soda or slaked lime and false for the other salts", () => {
    expect(mash({ bakingSoda: 0.1 }).raUnverified).toBe(true);
    expect(mash({ slakedLime: 0.1 }).raUnverified).toBe(true);
    for (const salt of ["gypsum", "calciumChloride", "epsomSalt", "canningSalt"] as const) {
      expect(mash({ [salt]: 1 }).raUnverified).toBe(false);
    }
    expect(mash({}).raUnverified).toBe(false);
  });

  it("raUnverified is per target", () => {
    const r = calculateWater({
      source: RO,
      mashSalts: { ...NONE, bakingSoda: 1 },
      spargeSalts: NONE,
      mashVolumeL: 10,
      spargeVolumeL: 10,
    });
    expect([r.mash.raUnverified, r.sparge.raUnverified]).toEqual([true, false]);
  });
});

describe("volume rounding", () => {
  const salts: SaltGrams = { ...NONE, gypsum: 2.43, calciumChloride: 9.29, bakingSoda: 0.66 };
  const input = (mashL: number, spargeL: number): WaterInput => ({
    source: { ...RO, calciumPpm: 16, alkalinityPpmAsCaCO3: 40 },
    mashSalts: salts,
    spargeSalts: salts,
    mashVolumeL: mashL,
    spargeVolumeL: spargeL,
  });

  it("rounds volumes to 2 decimals before the ion arithmetic", () => {
    const unrounded = calculateWater(input(19.154, 9.336));
    expect(unrounded).toEqual(calculateWater(input(19.15, 9.34)));
    const manual =
      16 +
      (2.43 * SALT_FRACTIONS.gypsum.calcium * 1000) / 19.154 +
      (9.29 * SALT_FRACTIONS.calciumChlorideDihydrate.calcium * 1000) / 19.154;
    expect(unrounded.mash.calciumPpm).not.toBeCloseTo(manual, 6);
  });
});

describe("salt fractions", () => {
  const W = { H: 1.01, C: 12.011, O: 15.999, Na: 22.99, Mg: 24.31, S: 32.06, Cl: 35.453, Ca: 40.08 };
  const H2O = 2 * W.H + W.O;
  const SO4 = W.S + 4 * W.O;
  const HCO3 = W.H + W.C + 3 * W.O;

  it("match the independent molar-mass derivation to 1e-6", () => {
    const gypsumM = W.Ca + SO4 + 2 * H2O;
    expect(SALT_FRACTIONS.gypsum.calcium).toBeCloseTo(W.Ca / gypsumM, 6);
    expect(SALT_FRACTIONS.gypsum.sulfate).toBeCloseTo(SO4 / gypsumM, 6);
    const dihydrateM = W.Ca + 2 * W.Cl + 2 * H2O;
    expect(SALT_FRACTIONS.calciumChlorideDihydrate.calcium).toBeCloseTo(W.Ca / dihydrateM, 6);
    expect(SALT_FRACTIONS.calciumChlorideDihydrate.chloride).toBeCloseTo((2 * W.Cl) / dihydrateM, 6);
    const anhydrousM = W.Ca + 2 * W.Cl;
    expect(SALT_FRACTIONS.calciumChlorideAnhydrous.calcium).toBeCloseTo(W.Ca / anhydrousM, 6);
    expect(SALT_FRACTIONS.calciumChlorideAnhydrous.chloride).toBeCloseTo((2 * W.Cl) / anhydrousM, 6);
    const epsomM = W.Mg + SO4 + 7 * H2O;
    expect(SALT_FRACTIONS.epsomSalt.magnesium).toBeCloseTo(W.Mg / epsomM, 6);
    expect(SALT_FRACTIONS.epsomSalt.sulfate).toBeCloseTo(SO4 / epsomM, 6);
    const nacl = W.Na + W.Cl;
    expect(SALT_FRACTIONS.canningSalt.sodium).toBeCloseTo(W.Na / nacl, 6);
    expect(SALT_FRACTIONS.canningSalt.chloride).toBeCloseTo(W.Cl / nacl, 6);
    const soda = W.Na + HCO3;
    expect(SALT_FRACTIONS.bakingSoda.sodium).toBeCloseTo(W.Na / soda, 6);
    expect(SALT_FRACTIONS.bakingSoda.alkalinityAsCaCO3).toBeCloseTo(HCO3 / 1.22 / soda, 6);
    const lime = W.Ca + 2 * (W.O + W.H);
    expect(SALT_FRACTIONS.slakedLime.calcium).toBeCloseTo(W.Ca / lime, 6);
    expect(SALT_FRACTIONS.slakedLime.alkalinityAsCaCO3).toBeCloseTo((2 * 50.04) / lime, 6);
  });

  it("differ from the engine fractions only in gypsum sulfate and baking soda alkalinity", () => {
    expect(CALIBRATED_FRACTIONS.gypsum.sulfate).not.toBeCloseTo(SALT_FRACTIONS.gypsum.sulfate, 3);
    expect(CALIBRATED_FRACTIONS.bakingSoda.alkalinityAsCaCO3).not.toBeCloseTo(
      SALT_FRACTIONS.bakingSoda.alkalinityAsCaCO3,
      3,
    );
    expect(CALIBRATED_FRACTIONS.epsomSalt).toEqual(SALT_FRACTIONS.epsomSalt);
    expect(CALIBRATED_FRACTIONS.slakedLime).toEqual(SALT_FRACTIONS.slakedLime);
  });
});

describe("no acid, dilution or pH input", () => {
  it("is enforced by the exported types", () => {
    const base: WaterInput = { source: RO, mashSalts: NONE, spargeSalts: NONE, mashVolumeL: 1, spargeVolumeL: 1 };
    // @ts-expect-error acid is not part of the input
    const withAcid: WaterInput = { ...base, acid: 1 };
    // @ts-expect-error dilution is not part of the input
    const withDilution: WaterInput = { ...base, dilution: 1 };
    // @ts-expect-error pH is not part of the input
    const withPh: WaterInput = { ...base, pH: 5.4 };
    // @ts-expect-error pH is not part of the result
    const result: WaterResult = { ...mash({}), pH: 5.4 };
    // @ts-expect-error acid is not part of the salt additions
    const salts: SaltGrams = { ...NONE, acid: 1 };
    expect([withAcid, withDilution, withPh, result, salts]).toHaveLength(5);
  });
});

describe("bicarbonate and alkalinity conversion", () => {
  it("maps 122 ppm HCO3 to 100 ppm alkalinity as CaCO3", () => {
    expect(bicarbonateToAlkalinity(122)).toBeCloseTo(100, 10);
    expect(alkalinityToBicarbonate(100)).toBeCloseTo(122, 10);
  });

  it("round-trips", () => {
    for (const value of [0, 1, 53.7, 244, 1000]) {
      expect(alkalinityToBicarbonate(bicarbonateToAlkalinity(value))).toBeCloseTo(value, 10);
      expect(bicarbonateToAlkalinity(alkalinityToBicarbonate(value))).toBeCloseTo(value, 10);
    }
  });
});
