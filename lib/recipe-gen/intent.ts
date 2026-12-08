import type { FermentableUse } from "@krausenbrew/brew-calc";
import {
  FERMENTABLE_USES,
  FERMENTATION_DAYS_MAX,
  FERMENTATION_DAYS_MIN,
  FERMENTATION_NAME_MAX,
  FERMENTATION_STEPS_MAX,
  FERMENTATION_TEMPERATURE_MAX_C,
  FERMENTATION_TEMPERATURE_MIN_C,
  MASH_STEPS_MAX,
  MASH_STEPS_MIN,
  MASH_TEMPERATURE_MAX_C,
  MASH_TEMPERATURE_MIN_C,
  MASH_TIME_MAX_MIN,
  MAX_NAME_LENGTH,
  MISC_MAX_LINES,
  validFermentationStep,
  validMashStep,
  validMiscLine,
  type FermentationStep,
  type MashStepLine,
  type MiscLine,
} from "../recipe/body";

export const HOP_ROLES = ["bittering", "flavour", "aroma", "whirlpool", "dryHop"] as const;
export type HopRole = (typeof HOP_ROLES)[number];

export type IntentStyle = { kind: "own"; id: string } | { kind: "text"; text: string };
export type IntentTargets = { og: number; ibu: number; ebc: number | null; batchSizeL: number };
export type IntentFermentable = { id: string; sharePercent: number; use: FermentableUse };
export type IntentHop = { id: string; role: HopRole; timeMin: number; bitternessPercent: number };

export type RecipeIntent = {
  name: string;
  description: string;
  rationale: string;
  style: IntentStyle;
  targets: IntentTargets;
  fermentables: IntentFermentable[];
  hops: IntentHop[];
  yeast: string;
  mashSteps: Omit<MashStepLine, "id">[];
  fermentationSteps: Omit<FermentationStep, "id">[];
  misc: Omit<MiscLine, "id">[];
  clone_of: string | null;
};

export type IntentProblem = { path: string; message: string };

export type IntentValidation = { ok: true; intent: RecipeIntent } | { ok: false; problems: IntentProblem[] };

const TOP_KEYS = [
  "name",
  "description",
  "rationale",
  "style",
  "targets",
  "fermentables",
  "hops",
  "yeast",
  "mashSteps",
  "fermentationSteps",
  "misc",
  "clone_of",
];
const TARGET_KEYS = ["og", "ibu", "ebc", "batchSizeL"];
const FERMENTABLE_KEYS = ["id", "sharePercent", "use"];
const HOP_KEYS = ["id", "role", "timeMin", "bitternessPercent"];
const MASH_KEYS = ["temperatureC", "timeMin"];
const FERMENTATION_KEYS = ["name", "temperatureC", "days"];
const MISC_KEYS = ["name", "amount", "unit", "stage", "timeMin", "notes"];
const AMOUNT_KEYS = ["massKg", "massG", "kg", "g", "grams", "ml", "amountKg", "amountG"];

const MAX_LINES = 20;
const DESCRIPTION_MAX = 500;
const RATIONALE_MAX = 2000;
const SHARE_SLACK = 1;

type Fields = Record<string, unknown>;

function isRecord(value: unknown): value is Fields {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function text(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.length >= min && value.length <= max;
}

function within(value: unknown, above: number, max: number): boolean {
  return finite(value) && value > above && value <= max;
}

function wholeMinutes(value: unknown, max: number): boolean {
  return finite(value) && Number.isInteger(value) && value >= 1 && value <= max;
}

const isId = (value: unknown) => text(value, 1, Infinity);
const isShare = (value: unknown) => within(value, 0, 100);
const isRole = (value: unknown): value is HopRole => HOP_ROLES.includes(value as HopRole);
const join = (path: string, key: string) => (path === "" ? key : `${path}.${key}`);

export function validateIntent(input: unknown): IntentValidation {
  const problems: IntentProblem[] = [];
  const problem = (path: string, message: string) => problems.push({ path, message });

  const record = (value: unknown, path: string, keys: readonly string[]): Fields | null => {
    if (!isRecord(value)) {
      problem(path, "Must be an object.");
      return null;
    }
    for (const key of Object.keys(value)) {
      if (keys.includes(key)) continue;
      problem(
        join(path, key),
        AMOUNT_KEYS.includes(key) ? "Amounts are computed by the engine; give shares and targets instead." : "Unknown key.",
      );
    }
    for (const key of keys) if (!(key in value)) problem(join(path, key), "Required.");
    return value;
  };

  const field = (fields: Fields, path: string, key: string, valid: (value: unknown) => boolean, message: string) => {
    if (key in fields && !valid(fields[key])) problem(join(path, key), message);
  };

  const list = (
    fields: Fields,
    key: string,
    min: number,
    max: number,
    keys: readonly string[],
    line: (item: Fields, path: string) => void,
  ): Fields[] | null => {
    if (!(key in fields)) return null;
    const value = fields[key];
    if (!Array.isArray(value) || value.length < min || value.length > max) {
      problem(key, `Must be a list of ${min} to ${max} lines.`);
      return null;
    }
    const lines = value.map((item, index) => record(item, `${key}[${index}]`, keys));
    lines.forEach((item, index) => item && line(item, `${key}[${index}]`));
    return lines.every((item) => item !== null) ? (lines as Fields[]) : null;
  };

  const sumsTo100 = (shares: number[], path: string, label: string) => {
    const sum = shares.reduce((total, share) => total + share, 0);
    if (Math.abs(sum - 100) > SHARE_SLACK) problem(path, `${label} must sum to 100 ± ${SHARE_SLACK}; they sum to ${sum}.`);
  };

  const root = record(input, "", TOP_KEYS);
  if (!root) return { ok: false, problems };

  field(
    root,
    "",
    "name",
    (value) => text(value, 1, MAX_NAME_LENGTH) && value === value.trim(),
    `Must be a trimmed name of 1 to ${MAX_NAME_LENGTH} characters.`,
  );
  field(root, "", "description", (value) => text(value, 0, DESCRIPTION_MAX), `Must be text of at most ${DESCRIPTION_MAX} characters.`);
  field(root, "", "rationale", (value) => text(value, 0, RATIONALE_MAX), `Must be text of at most ${RATIONALE_MAX} characters.`);
  field(root, "", "yeast", isId, "Must be a yeast id.");
  field(
    root,
    "",
    "clone_of",
    (value) => value === null || text(value, 1, MAX_NAME_LENGTH),
    `Must be null or 1 to ${MAX_NAME_LENGTH} characters.`,
  );

  if ("style" in root) {
    const style = root.style;
    if (!isRecord(style) || (style.kind !== "own" && style.kind !== "text")) {
      problem("style", 'Must be { kind: "own", id } or { kind: "text", text }.');
    } else if (style.kind === "own") {
      record(style, "style", ["kind", "id"]);
      field(style, "style", "id", isId, "Must be a style id.");
    } else {
      record(style, "style", ["kind", "text"]);
      field(style, "style", "text", (value) => text(value, 1, MAX_NAME_LENGTH), `Must be 1 to ${MAX_NAME_LENGTH} characters.`);
    }
  }

  if ("targets" in root) {
    const targets = record(root.targets, "targets", TARGET_KEYS);
    if (targets) {
      field(targets, "targets", "og", (value) => within(value, 1, 1.15), "Must be above 1.000 and at most 1.150.");
      field(targets, "targets", "ibu", (value) => finite(value) && value >= 0 && value <= 150, "Must be 0 to 150.");
      field(targets, "targets", "ebc", (value) => value === null || within(value, 0, 300), "Must be null, or above 0 and at most 300.");
      field(targets, "targets", "batchSizeL", (value) => within(value, 0, 100), "Must be above 0 and at most 100 L.");
    }
  }

  const fermentables = list(root, "fermentables", 1, MAX_LINES, FERMENTABLE_KEYS, (line, path) => {
    field(line, path, "id", isId, "Must be a fermentable id.");
    field(line, path, "sharePercent", isShare, "Must be above 0 and at most 100.");
    field(line, path, "use", (value) => FERMENTABLE_USES.includes(value as FermentableUse), `Must be one of ${FERMENTABLE_USES.join(", ")}.`);
  });
  if (fermentables && fermentables.every((line) => isShare(line.sharePercent))) {
    sumsTo100(
      fermentables.map((line) => line.sharePercent as number),
      "fermentables",
      "Grist shares",
    );
  }

  const hops = list(root, "hops", 0, MAX_LINES, HOP_KEYS, (line, path) => {
    field(line, path, "id", isId, "Must be a hop id.");
    field(line, path, "role", isRole, `Must be one of ${HOP_ROLES.join(", ")}.`);
    if (line.role === "dryHop") {
      field(line, path, "timeMin", (value) => value === 0, "A dry hop's time must be 0.");
      field(line, path, "bitternessPercent", (value) => value === 0, "A dry hop's bitterness share must be 0.");
    } else if (isRole(line.role)) {
      const max = line.role === "whirlpool" ? 120 : 60;
      field(line, path, "timeMin", (value) => wholeMinutes(value, max), `Must be a whole number of minutes from 1 to ${max}.`);
      field(line, path, "bitternessPercent", isShare, "Must be above 0 and at most 100.");
    }
  });
  const bittering = hops?.filter((line) => isRole(line.role) && line.role !== "dryHop") ?? [];
  if (hops && hops.every((line) => isRole(line.role)) && bittering.length > 0 && bittering.every((line) => isShare(line.bitternessPercent))) {
    sumsTo100(
      bittering.map((line) => line.bitternessPercent as number),
      "hops",
      "Bitterness shares",
    );
  }

  list(root, "mashSteps", MASH_STEPS_MIN, MASH_STEPS_MAX, MASH_KEYS, (line, path) => {
    if (!validMashStep({ ...line, id: path })) {
      problem(
        path,
        `Must have temperatureC from ${MASH_TEMPERATURE_MIN_C} to ${MASH_TEMPERATURE_MAX_C} and timeMin null or 0 to ${MASH_TIME_MAX_MIN}.`,
      );
    }
  });
  list(root, "fermentationSteps", 0, FERMENTATION_STEPS_MAX, FERMENTATION_KEYS, (line, path) => {
    if (!validFermentationStep({ ...line, id: path })) {
      problem(
        path,
        `Must have a trimmed name of 1 to ${FERMENTATION_NAME_MAX} characters, temperatureC from ${FERMENTATION_TEMPERATURE_MIN_C} to ${FERMENTATION_TEMPERATURE_MAX_C} and whole days from ${FERMENTATION_DAYS_MIN} to ${FERMENTATION_DAYS_MAX}.`,
      );
    }
  });
  list(root, "misc", 0, MISC_MAX_LINES, MISC_KEYS, (line, path) => {
    if (!validMiscLine({ ...line, id: path })) problem(path, "Breaks the recipe's misc limits: name, amount, unit, stage, time or notes.");
  });

  return problems.length === 0 ? { ok: true, intent: input as RecipeIntent } : { ok: false, problems };
}
