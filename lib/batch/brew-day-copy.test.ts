import { describe, expect, it } from "vitest";
import type { FermentableLine, HopLine, MiscLine, RecipeBody } from "../recipe/body";
import { generateSteps } from "./brew-day";
import { STEP_COPY, stepCopy } from "./brew-day-copy";
import { EQUIPMENT, WATER, recipe } from "./fixture";
import { buildBatchBody } from "./snapshot";

const base = recipe();

const hop = (id: string, use: HopLine["use"], timeMin: number): HopLine => ({ ...base.hops[0], id, use, timeMin });
const fermentable = (id: string, use: FermentableLine["use"]): FermentableLine => ({ ...base.fermentables[0], id, use });
const misc = (id: string, stage: MiscLine["stage"], timeMin: number | null = null): MiscLine => ({
  id,
  name: id,
  amount: 1,
  unit: "g",
  stage,
  timeMin,
  notes: "",
});

const full: RecipeBody = {
  ...base,
  fermentables: [fermentable("f-mash", "mash"), fermentable("f-late", "late"), fermentable("f-extract", "extract")],
  hops: [hop("h-fw", "firstWort", 0), hop("h-mash", "mash", 0), hop("h-boil", "boil", 60), hop("h-stand", "hopStand", 20), hop("h-dry", "dryHop", 0)],
  mashSteps: [
    { id: "r1", temperatureC: 65, timeMin: 60 },
    { id: "r2", temperatureC: 72, timeMin: 15 },
  ],
  misc: [
    misc("m-mash", "mash"),
    misc("m-timed", "boil", 15),
    misc("m-untimed", "boil"),
    misc("m-whirl", "whirlpool"),
    misc("m-ferm", "fermentation"),
    misc("m-pack", "packaging"),
  ],
  fermentationSteps: [
    { id: "p", name: "Primary", temperatureC: 19, days: 10 },
    { id: "w", name: "Warm", temperatureC: 21, days: 3 },
  ],
};

const EXPECTED: [string, keyof typeof STEP_COPY][] = [
  ["mash-water", "mashWater"],
  ["grain", "grain"],
  ["mash", "mash"],
  ["mash-r2", "mashLater"],
  ["misc-m-mash", "mashMisc"],
  ["sparge", "sparge"],
  ["pre-boil", "preBoil"],
  ["hop-h-fw", "firstWort"],
  ["grain-extract", "extract"],
  ["boil", "boil"],
  ["misc-m-untimed", "boilMiscUntimed"],
  ["hop-h-boil", "boilHop"],
  ["misc-m-timed", "boilMiscTimed"],
  ["late-f-late", "lateFermentable"],
  ["hop-h-stand", "hopStand"],
  ["misc-m-whirl", "whirlpoolMisc"],
  ["chill", "chill"],
  ["record-og", "recordOg"],
  ["pitch", "pitch"],
  ["ferm-p", "fermentationStep"],
  ["ferm-w", "fermentationStep"],
  ["hop-h-dry", "dryHop"],
  ["misc-m-ferm", "fermentationMisc"],
  ["misc-m-pack", "packagingMisc"],
];

const entries = Object.entries(STEP_COPY);
const strings = entries.flatMap(([kind, copy]) => [copy.title, copy.help, ...copy.how].map((text) => [kind, text]));

describe("stepCopy", () => {
  const batch = buildBatchBody({ recipeId: "r1", recipe: full, equipment: EQUIPMENT, waterProfiles: WATER })!;
  const snapshot = batch.recipe_snapshot.recipe;

  it("has copy for every step generateSteps returns", () => {
    const ids = generateSteps(snapshot, batch.calc_snapshot).map((step) => step.id);
    expect(ids).toEqual(EXPECTED.map(([id]) => id));
    for (const id of ids) {
      const copy = stepCopy(id, snapshot);
      expect(copy?.title, id).toBeTruthy();
      expect(copy?.help, id).toBeTruthy();
      expect(copy?.how.length, id).toBeGreaterThan(0);
      expect(copy?.how.every((line) => line.trim() !== ""), id).toBe(true);
    }
  });

  it("resolves each step id to the entry of its own kind", () => {
    for (const [id, kind] of EXPECTED) expect(stepCopy(id, snapshot), id).toBe(STEP_COPY[kind]);
    expect(new Set(EXPECTED.map(([, kind]) => kind))).toEqual(new Set(Object.keys(STEP_COPY)));
    expect(new Set(entries.map(([, copy]) => copy.title)).size).toBe(entries.length);
  });

  it("returns undefined for ids the recipe cannot produce", () => {
    for (const id of ["", "nope", "toString", "hop-none", "misc-none", "mash-none", "mash-r1", "late-f-mash", "ferm-none", "hop-h-mash"]) {
      expect(stepCopy(id, snapshot), id).toBeUndefined();
    }
    const old: RecipeBody = { ...full };
    delete old.misc;
    delete old.fermentationSteps;
    delete old.mashSteps;
    expect(stepCopy("misc-m-mash", old)).toBeUndefined();
    expect(stepCopy("ferm-p", old)).toBeUndefined();
    expect(stepCopy("mash-r2", old)).toBeUndefined();
    expect(stepCopy("hop-h-boil", old)).toBe(STEP_COPY.boilHop);
  });
});

describe("STEP_COPY", () => {
  it("holds no numbers, middle dots or welcome", () => {
    const banned = [/\p{N}/u, /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|quarter)\b/i, /·/, /welcome back/i];
    for (const [kind, text] of strings) {
      for (const pattern of banned) expect(text, kind).not.toMatch(pattern);
    }
  });

  it("gives each step exactly one sentence of help", () => {
    for (const [kind, { help }] of entries) expect(help, kind).toMatch(/^[^.!?…]+\.$/);
  });

  it("starts every title with a verb", () => {
    const verbs = ["Add", "Boil", "Change", "Check", "Chill", "Fill", "Keep", "Measure", "Pitch", "Rinse", "Soak", "Steep", "Stir"];
    for (const [kind, { title }] of entries) expect(verbs, kind).toContain(title.split(" ")[0]);
  });
});
