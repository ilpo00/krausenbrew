import type {
  Equipment,
  Fermentable,
  FermentableUse,
  Hop,
  HopForm,
  HopUse,
  Recipe,
  SaltGrams,
  Yeast,
} from "@krausenbrew/brew-calc";
import { toEngineEquipment, type EquipmentBody } from "../equipment/body";

export const SCHEMA_VERSION = 1;
export const TABLE = "recipe";
export const MAX_NAME_LENGTH = 100;
export const DEFAULT_MASH_TEMPERATURE_C = 66;
export const DEFAULT_MASH_TIME_MIN = 60;
export const DEFAULT_MASH_STEP_ID = "mash-step-1";
export const MASH_TEMPERATURE_MIN_C = 30;
export const MASH_TEMPERATURE_MAX_C = 80;
export const MASH_STEPS_MIN = 1;
export const MASH_STEPS_MAX = 10;
export const MASH_TIME_MAX_MIN = 300;
export const MISC_UNITS = ["g", "kg", "ml", "l", "tsp", "tbsp", "each"] as const;
export const MISC_STAGES = ["mash", "boil", "whirlpool", "fermentation", "packaging"] as const;
export const MISC_NAME_MAX = 100;
export const MISC_NOTES_MAX = 500;
export const MISC_AMOUNT_MAX = 1000;
export const MISC_TIME_MAX_MIN = 300;
export const MISC_MAX_LINES = 30;
export const FERMENTATION_STEPS_MAX = 10;
export const FERMENTATION_NAME_MAX = 100;
export const FERMENTATION_TEMPERATURE_MIN_C = 0;
export const FERMENTATION_TEMPERATURE_MAX_C = 40;
export const FERMENTATION_DAYS_MIN = 1;
export const FERMENTATION_DAYS_MAX = 365;
export const CLONE_OF_MAX = 100;
export const NOTES_MAX = 2000;
export const TASTE_KEYS = ["bitterness", "sweetness", "body", "fruitiness", "roast"] as const;
export const TASTE_MIN = 1;
export const TASTE_MAX = 5;

export const FERMENTABLE_USES: readonly FermentableUse[] = ["mash", "extract", "steep", "late"];
export const HOP_USES: readonly HopUse[] = ["mash", "firstWort", "boil", "hopStand", "dryHop"];
export const HOP_FORMS: readonly HopForm[] = ["leaf", "pellet", "plug"];

export type Ref = { kind: "catalog" | "custom"; id: string };

type Provenance = { id: string; name: string; ref?: Ref; verified?: boolean };

export type FermentableLine = Provenance & Fermentable;
export type HopLine = Provenance & Hop;
export type YeastLine = Provenance & Yeast;

export type LineKind = "fermentables" | "hops" | "yeasts";

export const SALTS = ["gypsum", "calciumChloride", "epsomSalt", "canningSalt", "bakingSoda", "slakedLime"] as const satisfies readonly (keyof SaltGrams)[];
export const MAX_SALT_GRAMS = 1000;

export const SALT_LABEL: Record<(typeof SALTS)[number], string> = {
  gypsum: "Gypsum",
  calciumChloride: "Calcium chloride",
  epsomSalt: "Epsom salt",
  canningSalt: "Canning salt",
  bakingSoda: "Baking soda",
  slakedLime: "Slaked lime",
};

export type WaterSelection = {
  sourceProfileId: string | null;
  targetProfileId: string | null;
  mashSalts: SaltGrams;
  spargeSalts: SaltGrams;
};

export type MashStepLine = { id: string; temperatureC: number; timeMin: number | null };

export type MiscUnit = (typeof MISC_UNITS)[number];
export type MiscStage = (typeof MISC_STAGES)[number];

export type MiscLine = {
  id: string;
  name: string;
  amount: number;
  unit: MiscUnit;
  stage: MiscStage;
  timeMin: number | null;
  notes: string;
};

export type FermentationStep = { id: string; name: string; temperatureC: number; days: number };

export type TasteKey = (typeof TASTE_KEYS)[number];
export type Taste = Partial<Record<TasteKey, number>>;

export type RecipeBody = {
  name: string;
  styleId: string | null;
  equipmentProfileId: string | null;
  batchSizeL: number;
  boilTimeMin: number;
  fermentables: FermentableLine[];
  hops: HopLine[];
  yeasts: YeastLine[];
  water: WaterSelection;
  mashSteps?: MashStepLine[];
  misc?: MiscLine[];
  fermentationSteps?: FermentationStep[];
  clone?: boolean;
  cloneOf?: string | null;
  notes?: string;
  taste?: Taste;
};

export function noSalts(): SaltGrams {
  return { gypsum: 0, calciumChloride: 0, epsomSalt: 0, canningSalt: 0, bakingSoda: 0, slakedLime: 0 };
}

export function newWater(): WaterSelection {
  return { sourceProfileId: null, targetProfileId: null, mashSalts: noSalts(), spargeSalts: noSalts() };
}

export function defaultMashStep(): MashStepLine {
  return { id: DEFAULT_MASH_STEP_ID, temperatureC: DEFAULT_MASH_TEMPERATURE_C, timeMin: DEFAULT_MASH_TIME_MIN };
}

export function newRecipeBody(name: string): RecipeBody {
  return {
    name,
    styleId: null,
    equipmentProfileId: null,
    batchSizeL: 23,
    boilTimeMin: 60,
    fermentables: [],
    hops: [],
    yeasts: [],
    water: newWater(),
    mashSteps: [defaultMashStep()],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function oneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

function nullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function validProvenance(line: Record<string, unknown>): boolean {
  if (typeof line.id !== "string" || line.id === "" || typeof line.name !== "string") return false;
  if (line.verified !== undefined && typeof line.verified !== "boolean") return false;
  if (line.ref === undefined) return true;
  return isRecord(line.ref) && oneOf(["catalog", "custom"], line.ref.kind) && typeof line.ref.id === "string";
}

function validFermentable(line: unknown): line is FermentableLine {
  return (
    isRecord(line) &&
    validProvenance(line) &&
    finite(line.massKg) &&
    finite(line.potentialPpg) &&
    finite(line.colourLovibond) &&
    oneOf(FERMENTABLE_USES, line.use) &&
    typeof line.fermentable === "boolean"
  );
}

export function validHop(line: unknown): line is HopLine {
  return (
    isRecord(line) &&
    validProvenance(line) &&
    oneOf(HOP_FORMS, line.form) &&
    finite(line.massG) &&
    finite(line.alphaAcidPercent) &&
    oneOf(HOP_USES, line.use) &&
    finite(line.timeMin) &&
    (line.temperatureC === null || finite(line.temperatureC))
  );
}

function validYeast(line: unknown): line is YeastLine {
  return isRecord(line) && validProvenance(line) && finite(line.attenuation);
}

function uniqueIds(...lists: { id: string }[][]): boolean {
  const ids = lists.flat().map((line) => line.id);
  return new Set(ids).size === ids.length;
}

function validSalts(value: unknown): value is SaltGrams {
  return (
    isRecord(value) &&
    SALTS.every((salt) => finite(value[salt]) && (value[salt] as number) >= 0 && (value[salt] as number) <= MAX_SALT_GRAMS)
  );
}

function validWater(value: unknown): boolean {
  return (
    isRecord(value) &&
    nullableString(value.sourceProfileId) &&
    nullableString(value.targetProfileId) &&
    validSalts(value.mashSalts) &&
    validSalts(value.spargeSalts)
  );
}

export function withWater(body: RecipeBody): RecipeBody {
  return body.water === undefined ? { ...body, water: newWater() } : body;
}

export function withMashSteps(body: RecipeBody): RecipeBody & { mashSteps: MashStepLine[] } {
  return body.mashSteps === undefined ? { ...body, mashSteps: [defaultMashStep()] } : (body as RecipeBody & { mashSteps: MashStepLine[] });
}

export function withMisc(body: RecipeBody): RecipeBody & { misc: MiscLine[] } {
  return body.misc === undefined ? { ...body, misc: [] } : (body as RecipeBody & { misc: MiscLine[] });
}

export function withFermentationSteps(body: RecipeBody): RecipeBody & { fermentationSteps: FermentationStep[] } {
  return body.fermentationSteps === undefined
    ? { ...body, fermentationSteps: [] }
    : (body as RecipeBody & { fermentationSteps: FermentationStep[] });
}

export function miscStageHasTime(stage: MiscStage): boolean {
  return stage === "mash" || stage === "boil";
}

export function validMiscLine(line: unknown): line is MiscLine {
  return (
    isRecord(line) &&
    typeof line.id === "string" &&
    line.id !== "" &&
    typeof line.name === "string" &&
    line.name !== "" &&
    line.name === line.name.trim() &&
    line.name.length <= MISC_NAME_MAX &&
    finite(line.amount) &&
    line.amount > 0 &&
    line.amount <= MISC_AMOUNT_MAX &&
    oneOf(MISC_UNITS, line.unit) &&
    oneOf(MISC_STAGES, line.stage) &&
    (line.timeMin === null ||
      (miscStageHasTime(line.stage) &&
        Number.isInteger(line.timeMin) &&
        (line.timeMin as number) >= 0 &&
        (line.timeMin as number) <= MISC_TIME_MAX_MIN)) &&
    typeof line.notes === "string" &&
    line.notes.length <= MISC_NOTES_MAX
  );
}

function validMisc(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length <= MISC_MAX_LINES &&
    value.every(validMiscLine) &&
    new Set(value.map((line) => line.id)).size === value.length
  );
}

export function validFermentationStep(step: unknown): step is FermentationStep {
  return (
    isRecord(step) &&
    typeof step.id === "string" &&
    step.id !== "" &&
    typeof step.name === "string" &&
    step.name !== "" &&
    step.name === step.name.trim() &&
    step.name.length <= FERMENTATION_NAME_MAX &&
    finite(step.temperatureC) &&
    step.temperatureC >= FERMENTATION_TEMPERATURE_MIN_C &&
    step.temperatureC <= FERMENTATION_TEMPERATURE_MAX_C &&
    Number.isInteger(step.days) &&
    (step.days as number) >= FERMENTATION_DAYS_MIN &&
    (step.days as number) <= FERMENTATION_DAYS_MAX
  );
}

function validFermentationSteps(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length <= FERMENTATION_STEPS_MAX &&
    value.every(validFermentationStep) &&
    new Set(value.map((step) => step.id)).size === value.length
  );
}

export function validMashStep(step: unknown): step is MashStepLine {
  return (
    isRecord(step) &&
    typeof step.id === "string" &&
    step.id !== "" &&
    finite(step.temperatureC) &&
    step.temperatureC >= MASH_TEMPERATURE_MIN_C &&
    step.temperatureC <= MASH_TEMPERATURE_MAX_C &&
    (step.timeMin === null || (finite(step.timeMin) && step.timeMin >= 0 && step.timeMin <= MASH_TIME_MAX_MIN))
  );
}

function validMashSteps(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length >= MASH_STEPS_MIN &&
    value.length <= MASH_STEPS_MAX &&
    value.every(validMashStep) &&
    new Set(value.map((step) => step.id)).size === value.length
  );
}

function validCloneOf(value: unknown): boolean {
  return value === null || (typeof value === "string" && value !== "" && value === value.trim() && value.length <= CLONE_OF_MAX);
}

export function validTaste(value: unknown): value is Taste {
  return (
    isRecord(value) &&
    Object.entries(value).every(
      ([key, scale]) =>
        oneOf(TASTE_KEYS, key) && Number.isInteger(scale) && (scale as number) >= TASTE_MIN && (scale as number) <= TASTE_MAX,
    )
  );
}

export function validateRecipeBody(input: unknown): input is RecipeBody {
  if (!isRecord(input)) return false;
  if (input.water !== undefined && !validWater(input.water)) return false;
  if (input.mashSteps !== undefined && !validMashSteps(input.mashSteps)) return false;
  if (input.misc !== undefined && !validMisc(input.misc)) return false;
  if (input.fermentationSteps !== undefined && !validFermentationSteps(input.fermentationSteps)) return false;
  if (input.clone !== undefined && typeof input.clone !== "boolean") return false;
  if (input.cloneOf !== undefined && !validCloneOf(input.cloneOf)) return false;
  if (input.taste !== undefined && !validTaste(input.taste)) return false;
  if (input.notes !== undefined && (typeof input.notes !== "string" || input.notes.length > NOTES_MAX)) return false;
  const { name, fermentables, hops, yeasts } = input;
  if (typeof name !== "string" || name.length > MAX_NAME_LENGTH) return false;
  if (!nullableString(input.styleId) || !nullableString(input.equipmentProfileId)) return false;
  if (!finite(input.batchSizeL) || !finite(input.boilTimeMin)) return false;
  if (!Array.isArray(fermentables) || !fermentables.every(validFermentable)) return false;
  if (!Array.isArray(hops) || !hops.every(validHop)) return false;
  if (!Array.isArray(yeasts) || !yeasts.every(validYeast)) return false;
  return uniqueIds(fermentables, hops, yeasts);
}

export function toEngineRecipe(body: RecipeBody, equipment: EquipmentBody): Recipe {
  return {
    batchSizeL: body.batchSizeL,
    boilTimeMin: body.boilTimeMin,
    efficiency: equipment.efficiency,
    fermentables: body.fermentables.map((line) => ({
      massKg: line.massKg,
      potentialPpg: line.potentialPpg,
      colourLovibond: line.colourLovibond,
      use: line.use,
      fermentable: line.fermentable,
    })),
    hops: body.hops.map((line) => ({
      form: line.form,
      massG: line.massG,
      alphaAcidPercent: line.alphaAcidPercent,
      use: line.use,
      timeMin: line.timeMin,
      temperatureC: line.temperatureC,
    })),
    yeasts: body.yeasts.map((line) => ({ attenuation: line.attenuation })),
    mashSteps: withMashSteps(body).mashSteps.map((step) => ({ temperatureC: step.temperatureC })),
  };
}

export function toEngineInputs(body: RecipeBody, equipment: EquipmentBody): { recipe: Recipe; equipment: Equipment } {
  return { recipe: toEngineRecipe(body, equipment), equipment: toEngineEquipment(equipment) };
}
