export interface SourceWaterProfile {
  calciumPpm: number;
  magnesiumPpm: number;
  sodiumPpm: number;
  chloridePpm: number;
  sulfatePpm: number;
  alkalinityPpmAsCaCO3: number;
}

export type CalciumChlorideForm = "dihydrate" | "anhydrous";

export interface SaltGrams {
  gypsum: number;
  calciumChloride: number;
  epsomSalt: number;
  canningSalt: number;
  bakingSoda: number;
  slakedLime: number;
}

export interface WaterInput {
  source: SourceWaterProfile;
  mashSalts: SaltGrams;
  spargeSalts: SaltGrams;
  mashVolumeL: number;
  spargeVolumeL: number;
  calciumChlorideForm?: CalciumChlorideForm;
}

export interface WaterResult {
  calciumPpm: number;
  magnesiumPpm: number;
  sodiumPpm: number;
  chloridePpm: number;
  sulfatePpm: number;
  bicarbonatePpm: number;
  alkalinityPpmAsCaCO3: number;
  residualAlkalinityPpmAsCaCO3: number;
  sulfateToChlorideRatio: number;
  raUnverified: boolean;
}

export interface WaterTargets {
  mash: WaterResult;
  sparge: WaterResult;
}

export const ATOMIC_WEIGHT = {
  H: 1.01,
  C: 12.011,
  O: 15.999,
  Na: 22.99,
  Mg: 24.31,
  S: 32.06,
  Cl: 35.453,
  Ca: 40.08,
} as const;

export const HCO3_PER_ALKALINITY = 1.22;
export const CACO3_EQUIVALENT_WEIGHT = 50.04;

const { H, C, O, Na, Mg, S, Cl, Ca } = ATOMIC_WEIGHT;
const H2O = 2 * H + O;
const SO4 = S + 4 * O;
const HCO3 = H + C + 3 * O;

export interface SaltFractions {
  formula: string;
  molarMass: number;
  calcium: number;
  magnesium: number;
  sodium: number;
  chloride: number;
  sulfate: number;
  alkalinityAsCaCO3: number;
}

function fractions(
  formula: string,
  molarMass: number,
  gramsPerMole: Partial<Record<Exclude<keyof SaltFractions, "formula" | "molarMass">, number>>,
): SaltFractions {
  const f = (key: keyof typeof gramsPerMole) => (gramsPerMole[key] ?? 0) / molarMass;
  return {
    formula,
    molarMass,
    calcium: f("calcium"),
    magnesium: f("magnesium"),
    sodium: f("sodium"),
    chloride: f("chloride"),
    sulfate: f("sulfate"),
    alkalinityAsCaCO3: f("alkalinityAsCaCO3"),
  };
}

export const SALT_FRACTIONS = {
  gypsum: fractions("CaSO4.2H2O", Ca + SO4 + 2 * H2O, { calcium: Ca, sulfate: SO4 }),
  calciumChlorideDihydrate: fractions("CaCl2.2H2O", Ca + 2 * Cl + 2 * H2O, { calcium: Ca, chloride: 2 * Cl }),
  calciumChlorideAnhydrous: fractions("CaCl2", Ca + 2 * Cl, { calcium: Ca, chloride: 2 * Cl }),
  epsomSalt: fractions("MgSO4.7H2O", Mg + SO4 + 7 * H2O, { magnesium: Mg, sulfate: SO4 }),
  canningSalt: fractions("NaCl", Na + Cl, { sodium: Na, chloride: Cl }),
  bakingSoda: fractions("NaHCO3", Na + HCO3, {
    sodium: Na,
    alkalinityAsCaCO3: HCO3 / HCO3_PER_ALKALINITY,
  }),
  slakedLime: fractions("Ca(OH)2", Ca + 2 * (O + H), {
    calcium: Ca,
    alkalinityAsCaCO3: 2 * CACO3_EQUIVALENT_WEIGHT,
  }),
} as const;

export const GRAINFATHER_CALIBRATION = {
  gypsumSulfateFraction: 0.5557,
  bakingSodaAlkalinityFraction: 0.58917,
  bakingSodaSodiumFraction: 0.2737,
} as const;

export const CALIBRATED_FRACTIONS = {
  ...SALT_FRACTIONS,
  gypsum: { ...SALT_FRACTIONS.gypsum, sulfate: GRAINFATHER_CALIBRATION.gypsumSulfateFraction },
  bakingSoda: {
    ...SALT_FRACTIONS.bakingSoda,
    sodium: GRAINFATHER_CALIBRATION.bakingSodaSodiumFraction,
    alkalinityAsCaCO3: GRAINFATHER_CALIBRATION.bakingSodaAlkalinityFraction,
  },
} as const;

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function target(source: SourceWaterProfile, salts: SaltGrams, volumeL: number, caCl2: SaltFractions): WaterResult {
  const parts: [number, SaltFractions][] = [
    [salts.gypsum, CALIBRATED_FRACTIONS.gypsum],
    [salts.calciumChloride, caCl2],
    [salts.epsomSalt, CALIBRATED_FRACTIONS.epsomSalt],
    [salts.canningSalt, CALIBRATED_FRACTIONS.canningSalt],
    [salts.bakingSoda, CALIBRATED_FRACTIONS.bakingSoda],
    [salts.slakedLime, CALIBRATED_FRACTIONS.slakedLime],
  ];
  const add = (key: keyof Omit<SaltFractions, "formula" | "molarMass">) =>
    parts.reduce((sum, [g, fr]) => sum + (g * fr[key] * 1000) / volumeL, 0);
  const calcium = source.calciumPpm + add("calcium");
  const magnesium = source.magnesiumPpm + add("magnesium");
  const alkalinity = source.alkalinityPpmAsCaCO3 + add("alkalinityAsCaCO3");
  const chloride = source.chloridePpm + add("chloride");
  const sulfate = source.sulfatePpm + add("sulfate");
  return {
    calciumPpm: calcium,
    magnesiumPpm: magnesium,
    sodiumPpm: source.sodiumPpm + add("sodium"),
    chloridePpm: chloride,
    sulfatePpm: sulfate,
    bicarbonatePpm: alkalinity * HCO3_PER_ALKALINITY,
    alkalinityPpmAsCaCO3: alkalinity,
    residualAlkalinityPpmAsCaCO3: alkalinity - calcium / 1.4 - magnesium / 1.7,
    sulfateToChlorideRatio: sulfate / chloride,
    raUnverified: salts.slakedLime !== 0,
  };
}

/**
 * Ion balance of the mash and sparge water after salt additions. Volumes are rounded to 2 decimals
 * before any ion arithmetic. Alkalinity is ppm as CaCO3, HCO3 = alkalinity x 1.22.
 *
 * @formula ion_ppm = source_ppm + sum(salt_g x ion_fraction x 1000 / V_L); RA = alkalinity - Ca/1.4 - Mg/1.7; SO4:Cl = SO4 / Cl
 * @catalogue 6.2
 * @source Grainfather water calculator fixtures (8 of 9 snapshots, and baking soda readings without acid); molar masses per catalogue 6.2
 */
export function calculateWater(input: WaterInput): WaterTargets {
  const caCl2 =
    input.calciumChlorideForm === "anhydrous"
      ? CALIBRATED_FRACTIONS.calciumChlorideAnhydrous
      : CALIBRATED_FRACTIONS.calciumChlorideDihydrate;
  return {
    mash: target(input.source, input.mashSalts, round2(input.mashVolumeL), caCl2),
    sparge: target(input.source, input.spargeSalts, round2(input.spargeVolumeL), caCl2),
  };
}

/**
 * @formula alkalinity_as_CaCO3 = HCO3 / 1.22
 * @catalogue 6.2
 * @source ADR 0002 stores HCO3; the engine takes alkalinity as CaCO3
 */
export function bicarbonateToAlkalinity(hco3Ppm: number): number {
  return hco3Ppm / HCO3_PER_ALKALINITY;
}

/**
 * @formula HCO3 = alkalinity_as_CaCO3 x 1.22
 * @catalogue 6.2
 * @source ADR 0002 stores HCO3; the engine takes alkalinity as CaCO3
 */
export function alkalinityToBicarbonate(alkalinityPpmAsCaCO3: number): number {
  return alkalinityPpmAsCaCO3 * HCO3_PER_ALKALINITY;
}
