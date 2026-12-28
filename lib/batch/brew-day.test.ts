import { describe, expect, it } from "vitest";
import type { FermentableLine, HopLine, MiscLine, RecipeBody } from "../recipe/body";
import { generateSteps, type Step } from "./brew-day";
import { EQUIPMENT, WATER, recipe } from "./fixture";
import { buildBatchBody } from "./snapshot";

const NB = " ";

const hop = (id: string, name: string, use: HopLine["use"], massG: number, timeMin: number, temperatureC: number | null = null): HopLine => ({
  ...recipe().hops[0],
  id,
  name,
  use,
  massG,
  timeMin,
  temperatureC,
});

function batch(next: RecipeBody) {
  return buildBatchBody({ recipeId: "r1", recipe: next, equipment: EQUIPMENT, waterProfiles: WATER })!;
}

const flat = (steps: Step[]) => steps.map((step) => [step.id, step.title, ...step.details]);

const base = recipe();
const salted: RecipeBody = {
  ...base,
  water: {
    ...base.water,
    mashSalts: { ...base.water.mashSalts, gypsum: 3, calciumChloride: 0.25 },
    spargeSalts: { ...base.water.spargeSalts, gypsum: 1 },
  },
};
const rich: RecipeBody = {
  ...salted,
  hops: [
    hop("h-dry", "Dry hop", "dryHop", 40, 0),
    hop("h-b30", "Late boil", "boil", 20, 15),
    hop("h-fw", "First wort", "firstWort", 10, 0),
    hop("h-b60", "Bittering", "boil", 25.5, 60),
    hop("h-stand", "Whirlpool", "hopStand", 50, 20, 80),
    hop("h-mash", "Mash hop", "mash", 5, 0),
  ],
};

describe("generateSteps", () => {
  it("lists every step of a salted recipe with boil hops", () => {
    const b = batch(salted);
    expect(flat(generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot))).toEqual([
      ["mash-water", `Fill the mash water: ${b.calc_snapshot.numbers.mashL.toFixed(1)}${NB}L, heat to 71${NB}°C`, `Mash salts: Gypsum 3${NB}g, Calcium chloride 0.25${NB}g`],
      ["grain", "Add the grain", `${base.fermentables[0].name} 5${NB}kg`],
      ["mash", `Mash at 66${NB}°C for 60${NB}min`],
      ["sparge", `Sparge with ${b.calc_snapshot.numbers.spargeL.toFixed(1)}${NB}L at 75${NB}°C`, `Sparge salts: Gypsum 1${NB}g`],
      ["pre-boil", `Check the pre-boil volume: ${b.calc_snapshot.numbers.preBoilL.toFixed(1)}${NB}L`, `Cool the sample to 20${NB}°C before reading a hydrometer, then record it on the batch page.`],
      ["boil", `Boil for 60${NB}min at 100${NB}°C`],
      ["hop-h1", `Add ${base.hops[0].name} 30${NB}g at 60${NB}min`],
      ["chill", `Chill to 19${NB}°C and transfer ${b.calc_snapshot.numbers.postBoilL.toFixed(1)}${NB}L`],
      ["record-og", `Record the original gravity: expected ${b.calc_snapshot.numbers.og.toFixed(3)}${NB}SG`, `Cool the sample to 20${NB}°C before reading a hydrometer.`],
      ["pitch", `Pitch the yeast at 19${NB}°C`, base.yeasts[0].name],
    ]);
  });

  it("orders first wort, boil by descending time, hop stand and dry hops, and lists mash hops with the mash", () => {
    const b = batch(rich);
    const steps = generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot);
    expect(steps.map((step) => step.id)).toEqual([
      "mash-water",
      "grain",
      "mash",
      "sparge",
      "pre-boil",
      "hop-h-fw",
      "boil",
      "hop-h-b60",
      "hop-h-b30",
      "hop-h-stand",
      "chill",
      "record-og",
      "pitch",
      "hop-h-dry",
    ]);
    expect(steps[2].details).toEqual([`Mash hop: Mash hop 5${NB}g`]);
    expect(steps[5].title).toBe(`First wort hops: First wort 10${NB}g`);
    expect(steps[7].title).toBe(`Add Bittering 25.5${NB}g at 60${NB}min`);
    expect(steps[9].title).toBe(`Whirlpool: Whirlpool 50${NB}g for 20${NB}min at 80${NB}°C`);
    expect(steps[13]).toEqual({ id: "hop-h-dry", title: `Dry hop: Dry hop 40${NB}g`, details: [`At the end of primary, at 19${NB}°C`], amount: `40${NB}g` });
  });

  it("omits salts, hop stand, dry hops and yeast when the recipe has none", () => {
    const b = batch(base);
    const steps = generateSteps({ ...b.recipe_snapshot.recipe, hops: [], yeasts: [] }, b.calc_snapshot);
    expect(steps.map((step) => step.id)).toEqual(["mash-water", "grain", "mash", "sparge", "pre-boil", "boil", "chill", "record-og"]);
    expect(steps[0].details).toEqual([]);
    expect(steps[3].details).toEqual([]);
  });

  it("takes every amount from the snapshot", () => {
    const b = batch(rich);
    const { numbers } = b.calc_snapshot;
    const text = generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot)
      .flatMap((step) => [step.title, ...step.details])
      .join("\n");
    for (const value of [numbers.mashL, numbers.spargeL, numbers.preBoilL, numbers.postBoilL]) expect(text).toContain(`${value.toFixed(1)}${NB}L`);
    expect(text).toContain(`${numbers.og.toFixed(3)}${NB}SG`);
    expect(text).toContain(`Gypsum ${rich.water.mashSalts.gypsum}${NB}g`);
    expect(text).toContain(`Calcium chloride ${rich.water.mashSalts.calciumChloride}${NB}g`);
    expect(text).toContain(`Gypsum ${rich.water.spargeSalts.gypsum}${NB}g`);
    expect(text).toContain(`${rich.boilTimeMin}${NB}min`);
  });

  it("has stable unique ids and mentions no gravity but the expected OG", () => {
    for (const next of [salted, rich]) {
      const b = batch(next);
      const first = generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot);
      const second = generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot);
      expect(first.map((step) => step.id)).toEqual(second.map((step) => step.id));
      expect(new Set(first.map((step) => step.id)).size).toBe(first.length);
      const text = first.flatMap((step) => [step.title, ...step.details]).join("\n");
      const gravities = text.match(/\b1\.\d{3}\b/g) ?? [];
      expect(gravities).toEqual([b.calc_snapshot.numbers.og.toFixed(3)]);
    }
  });

  it("does not crash on a recipe saved before water existed", () => {
    const b = buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER })!;
    const old = { ...b.recipe_snapshot.recipe } as Partial<RecipeBody>;
    delete old.water;
    expect(generateSteps(old as RecipeBody, b.calc_snapshot).map((step) => step.id)).toContain("mash-water");
  });
});

describe("generateSteps with mash steps", () => {
  const run = (next: RecipeBody) => {
    const b = batch(next);
    return generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot);
  };
  const twoStep: RecipeBody = {
    ...rich,
    mashSteps: [
      { id: "m1", temperatureC: 63, timeMin: 60 },
      { id: "m2", temperatureC: 72, timeMin: null },
      { id: "m3", temperatureC: 78.5, timeMin: 10 },
    ],
  };

  it("emits the first step as mash and later ones as mash-<id>, between mash water and sparge", () => {
    const steps = run(twoStep);
    expect(steps.slice(0, 6).map((step) => step.id)).toEqual(["mash-water", "grain", "mash", "mash-m2", "mash-m3", "sparge"]);
    expect(steps[2].title).toBe(`Mash at 63${NB}°C for 60${NB}min`);
    expect(steps[3].title).toBe(`Mash at 72${NB}°C`);
    expect(steps[4].title).toBe(`Mash at 78.5${NB}°C for 10${NB}min`);
  });

  const mashTitles = (...times: (number | null)[]) =>
    run({ ...rich, mashSteps: times.map((timeMin, index) => ({ id: `m${index}`, temperatureC: 67, timeMin })) })
      .filter((step) => step.id.startsWith("mash") && step.id !== "mash-water")
      .map((step) => step.title);

  it("shows 60 min for an untimed first step without changing the body", () => {
    const b = batch({ ...rich, mashSteps: [{ id: "m1", temperatureC: 67, timeMin: null }] });
    const before = structuredClone(b.recipe_snapshot.recipe);
    const steps = generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot);
    expect(steps[2]).toMatchObject({ id: "mash", title: `Mash at 67${NB}°C for 60${NB}min`, amount: `67${NB}°C` });
    expect(b.recipe_snapshot.recipe).toEqual(before);
  });

  it("shows the default on the first of several untimed steps only", () => {
    expect(mashTitles(null, null, null)).toEqual([`Mash at 67${NB}°C for 60${NB}min`, `Mash at 67${NB}°C`, `Mash at 67${NB}°C`]);
  });

  it("shows an explicit first-step time as stored, including 0", () => {
    expect(mashTitles(45, null)).toEqual([`Mash at 67${NB}°C for 45${NB}min`, `Mash at 67${NB}°C`]);
    expect(mashTitles(0, null)).toEqual([`Mash at 67${NB}°C for 0${NB}min`, `Mash at 67${NB}°C`]);
  });

  it("keeps the mash hops on the first step only", () => {
    const steps = run(twoStep);
    expect(steps[2].details).toEqual([`Mash hop: Mash hop 5${NB}g`]);
    expect(steps[3].details).toEqual([]);
    expect(steps[4].details).toEqual([]);
  });

  it("gives the same output for a snapshot without mashSteps as for the single 66 step", () => {
    const explicit = run({ ...rich, mashSteps: [{ id: "x", temperatureC: 66, timeMin: null }] });
    const b = batch(rich);
    const old = { ...b.recipe_snapshot.recipe } as Partial<RecipeBody>;
    delete old.mashSteps;
    expect(generateSteps(old as RecipeBody, b.calc_snapshot)).toEqual(explicit);
    expect(explicit[2]).toEqual({ id: "mash", title: `Mash at 66${NB}°C for 60${NB}min`, details: [`Mash hop: Mash hop 5${NB}g`], amount: `66${NB}°C`, minutes: 60 });
  });
});

describe("generateSteps misc", () => {
  const line = (id: string, stage: MiscLine["stage"], timeMin: number | null, extra: Partial<MiscLine> = {}): MiscLine => ({
    id, name: ` Item ${id} `, amount: 1.5, unit: "g", stage, timeMin, notes: "", ...extra,
  });
  const ids = (next: RecipeBody) => {
    const b = batch(next);
    return generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot);
  };
  const order = (next: RecipeBody) => ids(next).map((step) => step.id);
  const hops: HopLine[] = [hop("h60", "Bittering", "boil", 25, 60), hop("h5", "Aroma", "boil", 10, 5), hop("h-dry", "Dry", "dryHop", 40, 0)];
  const withHops = (misc: MiscLine[]): RecipeBody => ({ ...base, hops, misc });

  it("matches a body with no misc when misc is empty", () => {
    expect(ids({ ...withHops([]), misc: [] })).toEqual(ids({ ...withHops([]), misc: undefined }));
    expect(order(withHops([]))).toEqual(["mash-water", "grain", "mash", "sparge", "pre-boil", "boil", "hop-h60", "hop-h5", "chill", "record-og", "pitch", "hop-h-dry"]);
  });

  it("shows a raw float amount rounded: hops to 1 dp, misc to 1 dp, misc kg to 1 dp", () => {
    const raw = 0.28997861320378865;
    const steps = ids({ ...base, hops: [hop("h-raw", "Raw", "boil", raw, 60)], misc: [line("a", "whirlpool", null, { amount: raw }), line("b", "whirlpool", null, { amount: raw, unit: "kg" })] });
    expect(steps.find((step) => step.id === "hop-h-raw")?.title).toBe(`Add Raw 0.3${NB}g at 60${NB}min`);
    expect(steps.find((step) => step.id === "misc-a")?.title).toBe(`Add Item a 0.3${NB}g`);
    expect(steps.find((step) => step.id === "misc-b")?.title).toBe(`Add Item b 0.3${NB}kg`);
    expect(steps.filter((step) => /^(hop|misc)-/.test(step.id)).map((step) => step.title).join("\n")).not.toMatch(/\d\.\d{2,}/);
  });

  it("titles a step with trimmed name, amount and trimmed notes", () => {
    const steps = ids(withHops([line("a", "whirlpool", null, { notes: "  stir well " }), line("b", "whirlpool", null, { amount: 2, unit: "each" })]));
    expect(steps.find((step) => step.id === "misc-a")).toEqual({ id: "misc-a", title: `Add Item a 1.5${NB}g`, details: ["stir well"], amount: `1.5${NB}g` });
    expect(steps.find((step) => step.id === "misc-b")).toEqual({ id: "misc-b", title: `Add Item b 2${NB}each`, details: [], amount: `2${NB}each` });
  });

  it("never shows a positive amount as 0", () => {
    const steps = ids(withHops([line("a", "whirlpool", null, { amount: 0.004 }), line("b", "whirlpool", null, { amount: 0.005, unit: "kg" })]));
    expect(steps.find((step) => step.id === "misc-a")?.title).toBe(`Add Item a 0.004${NB}g`);
    expect(steps.find((step) => step.id === "misc-b")?.title).toBe(`Add Item b 0.005${NB}kg`);
  });

  it("never uses exponent notation for tiny amounts", () => {
    const steps = ids(withHops([line("a", "whirlpool", null, { amount: 0.0000001 }), line("b", "whirlpool", null, { amount: 0.00000123, unit: "kg" })]));
    expect(steps.find((step) => step.id === "misc-a")?.title).toBe(`Add Item a 0.0000001${NB}g`);
    expect(steps.find((step) => step.id === "misc-b")?.title).toBe(`Add Item b 0.0000012${NB}kg`);
    const far = ids(withHops([line("c", "whirlpool", null, { amount: 1e-100 })])).find((step) => step.id === "misc-c")?.title ?? "";
    expect(far).toBe(`Add Item c 0.${"0".repeat(99)}1${NB}g`);
  });

  it("puts mash lines after the last mash step before sparge, with the duration", () => {
    const steps = ids(withHops([line("a", "mash", 20), line("b", "mash", null)]));
    expect(steps.map((step) => step.id).slice(0, 6)).toEqual(["mash-water", "grain", "mash", "misc-a", "misc-b", "sparge"]);
    expect(steps[3].title).toBe(`Add Item a 1.5${NB}g for 20${NB}min`);
    expect(steps[4].title).toBe(`Add Item b 1.5${NB}g`);
  });

  it("interleaves timed boil lines with hops by minutes, hops first on a tie", () => {
    const steps = ids(withHops([line("a", "boil", 15), line("b", "boil", 60), line("c", "boil", 5), line("d", "boil", 15)]));
    expect(steps.map((step) => step.id).slice(5, 12)).toEqual(["boil", "hop-h60", "misc-b", "misc-a", "misc-d", "hop-h5", "misc-c"]);
    expect(steps.find((step) => step.id === "misc-a")?.title).toBe(`Add Item a 1.5${NB}g at 15${NB}min`);
  });

  it("puts untimed boil lines straight after the boil step", () => {
    expect(order(withHops([line("a", "boil", null), line("b", "boil", null)])).slice(5, 9)).toEqual(["boil", "misc-a", "misc-b", "hop-h60"]);
  });

  it("puts whirlpool lines before chill", () => {
    const o = order({ ...withHops([line("a", "whirlpool", null)]), hops: [...hops, hop("h-s", "Stand", "hopStand", 5, 10)] });
    expect(o.slice(o.indexOf("hop-h-s"), o.indexOf("chill") + 1)).toEqual(["hop-h-s", "misc-a", "chill"]);
  });

  it("appends fermentation and packaging lines after the last step in recipe order", () => {
    const o = order(withHops([line("a", "packaging", null), line("b", "fermentation", null), line("c", "packaging", null)]));
    expect(o.slice(-4)).toEqual(["hop-h-dry", "misc-a", "misc-b", "misc-c"]);
  });
});

describe("generateSteps fermentables, pitch, fermentation and dry hops", () => {
  const ferm = (id: string, name: string, use: FermentableLine["use"], massKg: number): FermentableLine => ({ ...base.fermentables[0], id, name, use, massKg });
  const run = (next: RecipeBody) => {
    const b = batch(next);
    return generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot);
  };
  const ids = (next: RecipeBody) => run(next).map((step) => step.id);
  const full: RecipeBody = {
    ...base,
    fermentables: [
      ferm("f-m", "Pale", "mash", 4),
      ferm("f-s", "Crystal", "steep", 0.5),
      ferm("f-e", "Dry extract", "extract", 1.25),
      ferm("f-l", "Lactose", "late", 0.3),
    ],
    hops: [hop("h-dry", "Dry", "dryHop", 40, 0), hop("h-b", "Bittering", "boil", 25, 60), hop("h-s", "Stand", "hopStand", 5, 10)],
    fermentationSteps: [
      { id: "p", name: "Primary", temperatureC: 18, days: 10 },
      { id: "c", name: "Cold crash", temperatureC: 2, days: 1 },
    ],
  };

  it("puts the grain after mash-water listing mash and steep fermentables only", () => {
    const steps = run(full);
    expect(steps.slice(0, 3).map((step) => step.id)).toEqual(["mash-water", "grain", "mash"]);
    expect(steps[1]).toEqual({ id: "grain", title: "Add the grain", details: [`Pale 4${NB}kg`, `Crystal 0.5${NB}kg`] });
  });

  it("omits grain when there are no mash or steep fermentables", () => {
    expect(ids({ ...full, fermentables: [ferm("f-e", "Dry extract", "extract", 1)] })).not.toContain("grain");
  });

  it("adds extract before the boil and not inside grain", () => {
    const o = ids(full);
    expect(o.indexOf("grain-extract")).toBeGreaterThan(o.indexOf("pre-boil"));
    expect(o.indexOf("grain-extract")).toBe(o.indexOf("boil") - 1);
    expect(run(full).find((step) => step.id === "grain-extract")?.details).toEqual([`Dry extract 1.25${NB}kg`]);
    expect(ids(base)).not.toContain("grain-extract");
  });

  it("adds late fermentables at flameout after the timed boil steps and before whirlpool and chill", () => {
    const steps = run(full);
    const o = steps.map((step) => step.id);
    expect(o.slice(o.indexOf("hop-h-b"), o.indexOf("chill") + 1)).toEqual(["hop-h-b", "late-f-l", "hop-h-s", "chill"]);
    expect(steps.find((step) => step.id === "late-f-l")?.title).toBe(`Add Lactose 0.3${NB}kg at flameout`);
  });

  it("puts pitch directly after record-og, then fermentation steps with dry hops after the first", () => {
    const steps = run(full);
    const o = steps.map((step) => step.id);
    expect(o.slice(o.indexOf("record-og"))).toEqual(["record-og", "pitch", "ferm-p", "hop-h-dry", "ferm-c"]);
    expect(steps.find((step) => step.id === "pitch")?.details).toEqual([base.yeasts[0].name]);
    expect(steps.find((step) => step.id === "ferm-p")?.title).toBe(`Primary: 18${NB}°C for 10${NB}days`);
    expect(steps.find((step) => step.id === "ferm-c")?.title).toBe(`Cold crash: 2${NB}°C for 1${NB}day`);
    expect(steps[o.indexOf("hop-h-dry")]).toEqual({ id: "hop-h-dry", title: `Dry hop: Dry 40${NB}g`, details: [`At the end of primary, at 18${NB}°C`], amount: `40${NB}g` });
  });

  it("puts fermentation and packaging misc after the last dry hop", () => {
    const misc = (id: string, stage: MiscLine["stage"]): MiscLine => ({ id, name: id, amount: 1, unit: "g", stage, timeMin: null, notes: "" });
    const o = ids({ ...full, hops: [...full.hops, hop("h-dry2", "Second", "dryHop", 10, 0)], misc: [misc("pack", "packaging"), misc("fin", "fermentation")] });
    expect(o.slice(o.indexOf("pitch"))).toEqual(["pitch", "ferm-p", "hop-h-dry", "hop-h-dry2", "ferm-c", "misc-pack", "misc-fin"]);
  });

  it("puts dry hops after pitch when there are no fermentation steps", () => {
    for (const fermentationSteps of [undefined, []]) {
      const steps = run({ ...full, fermentationSteps });
      const o = steps.map((step) => step.id);
      expect(o.slice(o.indexOf("record-og"))).toEqual(["record-og", "pitch", "hop-h-dry"]);
      expect(o.some((id) => id.startsWith("ferm-"))).toBe(false);
      expect(steps.flatMap((step) => [step.title, ...step.details]).join("\n")).not.toMatch(/ferment/i);
    }
  });

  it("never shows a positive fermentable mass as 0 or in exponent notation", () => {
    const steps = run({ ...full, fermentables: [ferm("f-m", "Pale", "mash", 0.0004), ferm("f-l", "Tiny", "late", 1e-7), ferm("f-z", "None", "mash", 0)] });
    const text = steps.flatMap((step) => [step.title, ...step.details]).join("\n");
    expect(text).toContain(`Pale 0.0004${NB}kg`);
    expect(text).toContain(`Add Tiny 0.0000001${NB}kg at flameout`);
    expect(text).toContain(`None 0${NB}kg`);
    expect(text).not.toMatch(/\de[+-]?\d/);
  });

  it("gives every kind of step its main amount, as written in the title", () => {
    const b = batch({
      ...full,
      hops: [...full.hops, hop("h-fw", "First", "firstWort", 10, 0), hop("h-warm", "Warm", "hopStand", 12.5, 20, 80)],
      mashSteps: [
        { id: "m1", temperatureC: 63, timeMin: 60 },
        { id: "m2", temperatureC: 72.5, timeMin: null },
      ],
      misc: [
        { id: "timed", name: "Moss", amount: 1, unit: "g", stage: "boil", timeMin: 15, notes: "" },
        { id: "count", name: "Tablet", amount: 2, unit: "each", stage: "whirlpool", timeMin: null, notes: "" },
      ],
    });
    const { numbers } = b.calc_snapshot;
    const litres = (value: number) => `${Number(value.toFixed(1))}${NB}L`;
    const steps = generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot);
    expect(Object.fromEntries(steps.map((step) => [step.id, step.amount]))).toEqual({
      "mash-water": litres(numbers.mashL),
      grain: undefined,
      mash: `63${NB}°C`,
      "mash-m2": `72.5${NB}°C`,
      sparge: litres(numbers.spargeL),
      "pre-boil": litres(numbers.preBoilL),
      "hop-h-fw": `10${NB}g`,
      "grain-extract": undefined,
      boil: `60${NB}min`,
      "hop-h-b": `25${NB}g`,
      "misc-timed": `1${NB}g`,
      "late-f-l": `0.3${NB}kg`,
      "hop-h-s": `5${NB}g`,
      "hop-h-warm": `12.5${NB}g`,
      "misc-count": `2${NB}each`,
      chill: litres(numbers.postBoilL),
      "record-og": `${Number(numbers.og.toFixed(3))}${NB}SG`,
      pitch: undefined,
      "ferm-p": `18${NB}°C`,
      "ferm-c": `2${NB}°C`,
      "hop-h-dry": `40${NB}g`,
    });
    for (const step of steps) expect(step.title).toContain(step.amount ?? "");
  });

  it("has unique ids with every kind of step", () => {
    const o = ids({ ...full, misc: [{ id: "m", name: "Moss", amount: 1, unit: "g", stage: "boil", timeMin: 15, notes: "" }] });
    expect(new Set(o).size).toBe(o.length);
    for (const id of ["grain", "grain-extract", "late-f-l", "pitch", "ferm-p", "ferm-c", "hop-h-dry", "misc-m"]) expect(o).toContain(id);
  });
});

describe("generateSteps temperatures", () => {
  const b = batch(rich);
  const at = (id: string, grain?: number) =>
    generateSteps(b.recipe_snapshot.recipe, b.calc_snapshot, grain).find((step) => step.id === id)!;

  it("shows the strike temperature and raises it for colder grain", () => {
    const celsius = (grain: number) => Number(at("mash-water", grain).temperature!.split(NB)[0]);
    expect(celsius(5)).toBeGreaterThan(celsius(20));
    expect(celsius(20)).toBeGreaterThan(66);
  });

  it("gives a temperature for every heating, cooling and pitching step", () => {
    for (const id of ["mash-water", "sparge", "boil", "hop-h-stand", "chill", "pitch"]) {
      expect(at(id).temperature, id).toMatch(/°C$/);
    }
  });

  it("shows the whirlpool temperature the bitterness was calculated at when none is set", () => {
    const unset = batch({ ...rich, hops: rich.hops.map((line) => ({ ...line, temperatureC: null })) });
    const step = generateSteps(unset.recipe_snapshot.recipe, unset.calc_snapshot).find((item) => item.id === "hop-h-stand")!;
    expect(step.temperature).toBe(`90${NB}°C`);
  });
});
