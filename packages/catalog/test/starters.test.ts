import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { starterProblems, starters } from "../src/index";

const FILE = JSON.parse(readFileSync(join(import.meta.dirname, "../data/starters.json"), "utf8"));

type Item = Record<string, unknown> & { fermentables: Record<string, unknown>[]; hops: Record<string, unknown>[]; fermentationSteps?: unknown };

const STEP = { name: "Primary", temperatureC: 19, days: 10 };

function withItem(change: (item: Item) => void, index = 0) {
  const file = structuredClone(FILE);
  change(file.items[index]);
  return file;
}

describe("committed starters", () => {
  it("validate and list the six drafts in order", () => {
    expect(starterProblems(FILE)).toEqual([]);
    expect(starters.map((starter) => starter.slug)).toEqual([
      "citra-pale-ale",
      "czech-pils",
      "brown-porter",
      "farmhouse-saison",
      "kveik-ipa",
      "weissbier",
    ]);
  });

  it("add the saison's sugar late", () => {
    const saison = starters.find((starter) => starter.slug === "farmhouse-saison")!;
    expect(saison.fermentables.find((line) => line.id === "table-sugar-sucrose")?.use).toBe("late");
  });
});

describe("starterProblems", () => {
  it("rejects ids not in the catalogue, one problem per case", () => {
    expect(starterProblems(withItem((item) => (item.fermentables[0].id = "no-such-malt")))).toHaveLength(1);
    expect(starterProblems(withItem((item) => (item.hops[0].id = "no-such-hop")))).toHaveLength(1);
    expect(starterProblems(withItem((item) => (item.yeast = "no-such-yeast")))).toHaveLength(1);
    expect(starterProblems(withItem((item) => (item.hops[0].id = "pilsner-malt")))).toHaveLength(1);
  });

  it("rejects a blurb that states a number, which only the engine may compute", () => {
    for (const blurb of ["Good at 4.8 %.", "About 40 IBU.", "OG 1.050, dry finish."]) {
      expect(starterProblems(withItem((item) => (item.blurb = blurb))), blurb).toEqual(["items[0]: blurb states a number"]);
    }
  });

  it("rejects a duplicated slug and a slug that is not lowercase-hyphenated", () => {
    expect(starterProblems(withItem((item) => (item.slug = FILE.items[1].slug)))).toEqual(["slug czech-pils is used more than once"]);
    for (const slug of ["Citra-pale-ale", "citra_pale_ale", "citra--pale", "-citra", "citra pale"]) {
      expect(starterProblems(withItem((item) => (item.slug = slug))), slug).toHaveLength(1);
    }
  });

  it("rejects an extra key on an item or a line, and a missing key", () => {
    for (const key of ["og", "ibu", "abv", "ebc"]) {
      expect(starterProblems(withItem((item) => (item[key] = 1))), key).toEqual([`items[0]: unexpected key ${key}`]);
      expect(starterProblems(withItem((item) => (item.fermentables[0][key] = 1))), key).toHaveLength(1);
      expect(starterProblems(withItem((item) => (item.hops[0][key] = 1))), key).toHaveLength(1);
    }
    for (const key of ["slug", "name", "style", "blurb", "authored_by", "verified", "fermentables", "hops", "yeast", "mashTemperatureC"]) {
      const problems = starterProblems(withItem((item) => delete item[key]));
      expect(problems, key).toContain(`items[0]: missing ${key}`);
    }
    for (const key of ["id", "massKg"]) {
      expect(starterProblems(withItem((item) => delete item.fermentables[0][key]))).toContain(`items[0].fermentables[0]: missing ${key}`);
    }
    for (const key of ["id", "massG", "use", "timeMin"]) {
      expect(starterProblems(withItem((item) => delete item.hops[0][key]))).toContain(`items[0].hops[0]: missing ${key}`);
    }
  });

  it("rejects out-of-range values", () => {
    for (const massKg of [0, 16]) expect(starterProblems(withItem((item) => (item.fermentables[0].massKg = massKg))), `${massKg}`).toHaveLength(1);
    for (const massG of [0, 501]) expect(starterProblems(withItem((item) => (item.hops[0].massG = massG))), `${massG}`).toHaveLength(1);
    for (const timeMin of [-1, 121, 2.5]) expect(starterProblems(withItem((item) => (item.hops[0].timeMin = timeMin))), `${timeMin}`).toHaveLength(1);
    for (const mash of [59, 73]) expect(starterProblems(withItem((item) => (item.mashTemperatureC = mash))), `${mash}`).toHaveLength(1);
    expect(starterProblems(withItem((item) => (item.hops[0].use = "firstWort")))).toHaveLength(1);
    expect(starterProblems(withItem((item) => (item.fermentables[0].massKg = 15)))).toEqual([]);
    expect(starterProblems(withItem((item) => (item.hops[0].massG = 500)))).toEqual([]);
    expect(starterProblems(withItem((item) => (item.mashTemperatureC = 72)))).toEqual([]);
  });

  it("accepts a fermentable use the recipe editor allows and rejects any other", () => {
    for (const use of ["mash", "extract", "steep", "late"]) {
      expect(starterProblems(withItem((item) => (item.fermentables[0].use = use))), use).toEqual([]);
    }
    expect(starterProblems(withItem((item) => (item.fermentables[0].use = "boil")))).toEqual([
      "items[0].fermentables[0]: use must be one of mash, extract, steep, late",
    ]);
  });

  it("rejects BJCP names, guideline codes and a verified starter", () => {
    expect(starterProblems(withItem((item) => (item.style = "bjcp pale ale")))).toHaveLength(1);
    expect(starterProblems(withItem((item) => (item.name = "BJCP pale")))).toHaveLength(1);
    expect(starterProblems(withItem((item) => (item.style = "21A IPA")))).toHaveLength(1);
    expect(starterProblems(withItem((item) => (item.name = "Pale 1B")))).toHaveLength(1);
    expect(starterProblems(withItem((item) => (item.verified = true)))).toEqual(["items[0]: verified must be false"]);
    expect(starterProblems(withItem((item) => (item.verified = "false")))).toHaveLength(1);
  });

  it("rejects a wrong header, empty items and empty text", () => {
    expect(starterProblems({ ...FILE, schema_version: 2 })).toEqual(["schema_version must be 1"]);
    expect(starterProblems({ ...FILE, dataset: "hops" })).toHaveLength(1);
    expect(starterProblems({ ...FILE, items: [] })).toEqual(["items must be a non-empty array"]);
    expect(starterProblems(withItem((item) => (item.blurb = " ")))).toHaveLength(1);
    expect(starterProblems(withItem((item) => (item.fermentables = [])))).toHaveLength(1);
  });
});

describe("fermentation steps", () => {
  it("accepts a valid plan and an item without the key", () => {
    expect(starterProblems(withItem((item) => (item.fermentationSteps = [STEP, { ...STEP, name: "Warm finish" }])))).toEqual([]);
    expect(starterProblems(withItem((item) => delete item.fermentationSteps))).toEqual([]);
  });

  it.each([
    ["an unknown key in a step", [{ ...STEP, note: "x" }]],
    ["eleven steps", Array.from({ length: 11 }, () => STEP)],
    ["an empty name", [{ ...STEP, name: "" }]],
    ["a 101-character name", [{ ...STEP, name: "a".repeat(101) }]],
    ["a name with surrounding spaces", [{ ...STEP, name: " Primary " }]],
    ["a temperature of -1", [{ ...STEP, temperatureC: -1 }]],
    ["a temperature of 41", [{ ...STEP, temperatureC: 41 }]],
    ["days of 0", [{ ...STEP, days: 0 }]],
    ["days of 366", [{ ...STEP, days: 366 }]],
    ["days of 1.5", [{ ...STEP, days: 1.5 }]],
    ["a non-array value", "Primary"],
    ["a step that is not an object", ["Primary"]],
    ["a step with a missing key", [{ name: "Primary", days: 3 }]],
  ])("rejects %s", (_title, value) => {
    expect(starterProblems(withItem((item) => (item.fermentationSteps = value)))).not.toEqual([]);
  });

  it("gives every committed starter 1 to 3 valid steps with plain names", () => {
    for (const starter of starters) {
      const steps = starter.fermentationSteps ?? [];
      expect(steps.length, starter.slug).toBeGreaterThanOrEqual(1);
      expect(steps.length, starter.slug).toBeLessThanOrEqual(3);
      for (const step of steps) expect(step.name, starter.slug).not.toMatch(/\d|bjcp|grainfather/i);
    }
    expect(starterProblems(FILE)).toEqual([]);
  });
});
