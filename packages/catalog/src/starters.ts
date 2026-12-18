import type { FermentableUse } from "@krausenbrew/brew-calc";
import startersData from "../data/starters.json";
import fermentablesData from "../data/fermentables.json";
import hopsData from "../data/hops.json";
import yeastsData from "../data/yeasts.json";

export const STARTER_FERMENTABLE_USES: readonly FermentableUse[] = ["mash", "extract", "steep", "late"];
export const STARTER_HOP_USES = ["boil", "hopStand", "dryHop"] as const;

export type StarterHopUse = (typeof STARTER_HOP_USES)[number];

export type StarterFermentable = { id: string; massKg: number; use?: FermentableUse };
export type StarterHop = { id: string; massG: number; use: StarterHopUse; timeMin: number };

export type StarterFermentationStep = { name: string; temperatureC: number; days: number };

export type Starter = {
  slug: string;
  name: string;
  style: string;
  blurb: string;
  authored_by: "Krausenbrew";
  verified: false;
  fermentables: StarterFermentable[];
  hops: StarterHop[];
  yeast: string;
  mashTemperatureC: number;
  fermentationSteps?: StarterFermentationStep[];
};

const ITEM_KEYS = ["slug", "name", "style", "blurb", "authored_by", "verified", "fermentables", "hops", "yeast", "mashTemperatureC"];
const ITEM_OPTIONAL_KEYS = ["fermentationSteps"];
const FERMENTATION_STEP_KEYS = ["name", "temperatureC", "days"];
const FERMENTATION_STEPS_MAX = 10;
const FERMENTABLE_KEYS = ["id", "massKg"];
const FERMENTABLE_OPTIONAL_KEYS = ["use"];
const HOP_KEYS = ["id", "massG", "use", "timeMin"];
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const GUIDELINE_CODE = /\b\d{1,2}[A-Z]\b/;

const FERMENTABLE_IDS = new Set(fermentablesData.items.map((item) => item.id));
const HOP_IDS = new Set(hopsData.items.map((item) => item.id));
const YEAST_IDS = new Set(yeastsData.items.map((item) => item.id));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keyProblems(where: string, value: Record<string, unknown>, required: string[], optional: string[] = []): string[] {
  const missing = required.filter((key) => !(key in value)).map((key) => `${where}: missing ${key}`);
  const extra = Object.keys(value)
    .filter((key) => !required.includes(key) && !optional.includes(key))
    .map((key) => `${where}: unexpected key ${key}`);
  return [...missing, ...extra];
}

function inRange(value: unknown, min: number, max: number, minExclusive = false): boolean {
  return typeof value === "number" && Number.isFinite(value) && (minExclusive ? value > min : value >= min) && value <= max;
}

function textProblems(where: string, item: Record<string, unknown>): string[] {
  const problems: string[] = [];
  for (const key of ["name", "style", "blurb"]) {
    const value = item[key];
    if (typeof value !== "string" || value.trim() === "" || value !== value.trim()) problems.push(`${where}: ${key} must be non-empty trimmed text`);
  }
  if (typeof item.blurb === "string" && /\d/.test(item.blurb)) problems.push(`${where}: blurb states a number`);
  for (const key of ["name", "style"]) {
    const value = item[key];
    if (typeof value !== "string") continue;
    if (/bjcp/i.test(value)) problems.push(`${where}: ${key} names BJCP`);
    if (GUIDELINE_CODE.test(value)) problems.push(`${where}: ${key} has a guideline code`);
  }
  return problems;
}

function fermentableProblems(where: string, line: unknown): string[] {
  if (!isRecord(line)) return [`${where}: not an object`];
  const problems = keyProblems(where, line, FERMENTABLE_KEYS, FERMENTABLE_OPTIONAL_KEYS);
  if (!FERMENTABLE_IDS.has(line.id as string)) problems.push(`${where}: ${String(line.id)} is not a catalogue fermentable`);
  if (!inRange(line.massKg, 0, 15, true)) problems.push(`${where}: massKg must be above 0 and at most 15`);
  if ("use" in line && !(STARTER_FERMENTABLE_USES as readonly unknown[]).includes(line.use)) {
    problems.push(`${where}: use must be one of ${STARTER_FERMENTABLE_USES.join(", ")}`);
  }
  return problems;
}

function hopProblems(where: string, line: unknown): string[] {
  if (!isRecord(line)) return [`${where}: not an object`];
  const problems = keyProblems(where, line, HOP_KEYS);
  if (!HOP_IDS.has(line.id as string)) problems.push(`${where}: ${String(line.id)} is not a catalogue hop`);
  if (!inRange(line.massG, 0, 500, true)) problems.push(`${where}: massG must be above 0 and at most 500`);
  if (!(STARTER_HOP_USES as readonly unknown[]).includes(line.use)) problems.push(`${where}: use must be one of ${STARTER_HOP_USES.join(", ")}`);
  if (!Number.isInteger(line.timeMin) || !inRange(line.timeMin, 0, 120)) problems.push(`${where}: timeMin must be a whole number 0 to 120`);
  return problems;
}

function fermentationStepProblems(where: string, step: unknown): string[] {
  if (!isRecord(step)) return [`${where}: not an object`];
  const problems = keyProblems(where, step, FERMENTATION_STEP_KEYS);
  const name = step.name;
  if (typeof name !== "string" || name.trim() === "" || name !== name.trim() || name.length > 100) {
    problems.push(`${where}: name must be 1 to 100 trimmed characters`);
  }
  if (!inRange(step.temperatureC, 0, 40)) problems.push(`${where}: temperatureC must be 0 to 40`);
  if (!Number.isInteger(step.days) || !inRange(step.days, 1, 365)) problems.push(`${where}: days must be a whole number 1 to 365`);
  return problems;
}

function lineProblems(where: string, value: unknown, check: (where: string, line: unknown) => string[], required: boolean): string[] {
  if (!Array.isArray(value)) return [`${where} must be an array`];
  if (required && value.length === 0) return [`${where} needs at least one line`];
  return value.flatMap((line, index) => check(`${where}[${index}]`, line));
}

function itemProblems(item: unknown, index: number): string[] {
  const where = `items[${index}]`;
  if (!isRecord(item)) return [`${where}: not an object`];
  const problems = keyProblems(where, item, ITEM_KEYS, ITEM_OPTIONAL_KEYS);
  if (typeof item.slug !== "string" || !SLUG.test(item.slug)) problems.push(`${where}: slug must be lowercase and hyphenated`);
  problems.push(...textProblems(where, item));
  if (item.authored_by !== "Krausenbrew") problems.push(`${where}: authored_by must be Krausenbrew`);
  if (item.verified !== false) problems.push(`${where}: verified must be false`);
  problems.push(...lineProblems(`${where}.fermentables`, item.fermentables, fermentableProblems, true));
  problems.push(...lineProblems(`${where}.hops`, item.hops, hopProblems, false));
  if (!YEAST_IDS.has(item.yeast as string)) problems.push(`${where}: ${String(item.yeast)} is not a catalogue yeast`);
  if (!inRange(item.mashTemperatureC, 60, 72)) problems.push(`${where}: mashTemperatureC must be 60 to 72`);
  if ("fermentationSteps" in item) {
    const steps = item.fermentationSteps;
    if (!Array.isArray(steps)) problems.push(`${where}.fermentationSteps must be an array`);
    else if (steps.length > FERMENTATION_STEPS_MAX) problems.push(`${where}.fermentationSteps has more than ${FERMENTATION_STEPS_MAX} steps`);
    else problems.push(...steps.flatMap((step, stepIndex) => fermentationStepProblems(`${where}.fermentationSteps[${stepIndex}]`, step)));
  }
  return problems;
}

export function starterProblems(input: unknown): string[] {
  if (!isRecord(input)) return ["the file is not an object"];
  const problems: string[] = [];
  if (input.schema_version !== 1) problems.push("schema_version must be 1");
  if (input.dataset !== "starters") problems.push('dataset must be "starters"');
  if (!Array.isArray(input.items) || input.items.length === 0) return [...problems, "items must be a non-empty array"];
  problems.push(...input.items.flatMap(itemProblems));
  const slugs = input.items.map((item) => (isRecord(item) ? item.slug : undefined)).filter((slug) => typeof slug === "string");
  for (const slug of new Set(slugs.filter((slug, index) => slugs.indexOf(slug) !== index))) problems.push(`slug ${slug} is used more than once`);
  return problems;
}

export const starters: readonly Starter[] = startersData.items as Starter[];
