import { describe, expect, it } from "vitest";
import { newRecipeBody, type FermentableLine, type HopLine, type MiscLine, type RecipeBody, type YeastLine } from "../recipe/body";
import { NBSP } from "../recipe/fields";
import { buildShoppingList, shoppingListText } from "./shopping-list";

const malt = (id: string, name: string, massKg: number, ref?: FermentableLine["ref"]): FermentableLine => ({
  id, name, ref, massKg, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true,
});
const hop = (id: string, name: string, massG: number, ref?: HopLine["ref"], use: HopLine["use"] = "boil"): HopLine => ({
  id, name, ref, massG, form: "pellet", alphaAcidPercent: 6, use, timeMin: 60, temperatureC: null,
});
const yeast = (id: string, name: string, ref?: YeastLine["ref"]): YeastLine => ({ id, name, ref, attenuation: 0.75 });

const make = (parts: Partial<RecipeBody>): RecipeBody => ({ ...newRecipeBody("Ale"), ...parts });
const rows = (recipe: RecipeBody, title: string) => buildShoppingList(recipe).find((group) => group.title === title)?.rows;

describe("buildShoppingList", () => {
  it("sums one hop on three lines into a total plus one line per addition", () => {
    const ref = { kind: "catalog", id: "cascade" } as const;
    const list = make({ hops: [hop("a", "Cascade", 10, ref), hop("b", "Cascade", 10, ref, "dryHop"), hop("c", "Cascade", 10.4, ref, "hopStand")] });
    expect(rows(list, "Hops")).toEqual([
      {
        name: "Cascade",
        amount: `30${NBSP}g`,
        additions: [
          { label: `Boil${NBSP}60${NBSP}min`, amount: `10${NBSP}g` },
          { label: "Dry hop", amount: `10${NBSP}g` },
          { label: `Whirlpool${NBSP}60${NBSP}min`, amount: `10${NBSP}g` },
        ],
      },
    ]);
  });

  it("gives a single-addition hop a row with no additions key", () => {
    const row = rows(make({ hops: [hop("a", "Cascade", 30.4)] }), "Hops")![0];
    expect(row).toEqual({ name: "Cascade", amount: `30${NBSP}g` });
    expect("additions" in row).toBe(false);
  });

  it("labels boil 60, whirlpool 20 and dry hop in recipe order", () => {
    const list = make({
      hops: [
        { ...hop("a", "Citra", 20, undefined, "dryHop"), timeMin: 0 },
        hop("b", "Citra", 30),
        { ...hop("c", "Citra", 10, undefined, "hopStand"), timeMin: 20 },
        { ...hop("d", "Citra", 5, undefined, "firstWort"), timeMin: 70 },
      ],
    });
    expect(rows(list, "Hops")![0].additions!.map((addition) => addition.label)).toEqual([
      "Dry hop",
      `Boil${NBSP}60${NBSP}min`,
      `Whirlpool${NBSP}20${NBSP}min`,
      `First wort${NBSP}70${NBSP}min`,
    ]);
  });

  it("sums same hop, use and time into one addition and shows no breakdown when all share them", () => {
    const same = make({ hops: [hop("a", "Cascade", 10), hop("b", "Cascade", 5.5)] });
    expect(rows(same, "Hops")).toEqual([{ name: "Cascade", amount: `16${NBSP}g` }]);
    const mixed = make({ hops: [hop("a", "Cascade", 10), hop("b", "Cascade", 5), hop("c", "Cascade", 7, undefined, "dryHop")] });
    expect(rows(mixed, "Hops")![0].additions).toEqual([
      { label: `Boil${NBSP}60${NBSP}min`, amount: `15${NBSP}g` },
      { label: "Dry hop", amount: `7${NBSP}g` },
    ]);
  });

  it("rounds each addition and the total from unrounded sums without adjusting", () => {
    const list = make({ hops: [hop("a", "Cascade", 10.4), hop("b", "Cascade", 10.4, undefined, "dryHop"), hop("c", "Cascade", 10.4, undefined, "hopStand")] });
    const row = rows(list, "Hops")![0];
    expect(row.amount).toBe(`31${NBSP}g`);
    expect(row.additions!.map((addition) => addition.amount)).toEqual([`10${NBSP}g`, `10${NBSP}g`, `10${NBSP}g`]);
  });

  it("drops additions that round to zero and hides the breakdown when one is left", () => {
    const list = make({ hops: [hop("a", "Cascade", 10), hop("b", "Cascade", 0.3, undefined, "dryHop")] });
    expect(rows(list, "Hops")).toEqual([{ name: "Cascade", amount: `10${NBSP}g` }]);
  });

  it("leaves fermentable, yeast, salt and misc rows without additions", () => {
    const base = newRecipeBody("Ale");
    const list = make({
      fermentables: [malt("a", "Pale", 5), malt("b", "Pale", 1), malt("c", "Wheat", 1)],
      yeasts: [yeast("a", "US-05"), yeast("b", "US-05")],
      misc: [{ id: "m", name: "Moss", amount: 1, unit: "g", stage: "boil", timeMin: 15, notes: "" }, { id: "n", name: "Moss", amount: 1, unit: "g", stage: "boil", timeMin: 5, notes: "" }],
      water: { ...base.water, mashSalts: { ...base.water.mashSalts, gypsum: 1 }, spargeSalts: { ...base.water.spargeSalts, gypsum: 1 } },
    });
    for (const group of buildShoppingList(list)) for (const row of group.rows) expect("additions" in row).toBe(false);
  });

  it("identifies by ref, then by trimmed case-insensitive name", () => {
    const list = make({
      hops: [
        hop("a", "Cascade", 10, { kind: "catalog", id: "cascade" }),
        hop("b", "Cascade US", 5, { kind: "catalog", id: "cascade" }),
        hop("c", "Cascade", 7, { kind: "custom", id: "cascade" }),
        hop("d", " Saaz ", 4),
        hop("e", "saaz", 6),
        hop("f", "Cascade", 3),
      ],
    });
    expect(rows(list, "Hops")).toEqual([
      { name: "Cascade", amount: `15${NBSP}g` },
      { name: "Cascade", amount: `7${NBSP}g` },
      { name: "Saaz", amount: `10${NBSP}g` },
      { name: "Cascade", amount: `3${NBSP}g` },
    ]);
  });

  it("shows kg to 2 dp, grams under 1 kg and rounds the summed value", () => {
    const list = make({ fermentables: [malt("a", "Pale", 5), malt("b", "Crystal", 0.35), malt("c", "Wheat", 0.4), malt("d", "Wheat", 0.4), malt("e", "Oats", 1.234)] });
    expect(rows(list, "Fermentables")).toEqual([
      { name: "Pale", amount: `5${NBSP}kg` },
      { name: "Crystal", amount: `350${NBSP}g` },
      { name: "Wheat", amount: `800${NBSP}g` },
      { name: "Oats", amount: `1.23${NBSP}kg` },
    ]);
  });

  it("rounds hops to whole grams and omits zero rows", () => {
    const list = make({ hops: [hop("a", "Cascade", 30.4), hop("b", "Zero", 0)], fermentables: [malt("a", "None", 0)] });
    expect(rows(list, "Hops")).toEqual([{ name: "Cascade", amount: `30${NBSP}g` }]);
    expect(rows(list, "Fermentables")).toBeUndefined();
  });

  it("sums mash and sparge salts to 2 dp in checklist order and omits zero salts", () => {
    const base = newRecipeBody("Ale");
    const list = make({
      water: {
        ...base.water,
        mashSalts: { ...base.water.mashSalts, gypsum: 1.234, epsomSalt: 2 },
        spargeSalts: { ...base.water.spargeSalts, gypsum: 0.5, calciumChloride: 1 },
      },
    });
    expect(rows(list, "Water salts")).toEqual([
      { name: "Gypsum", amount: `1.73${NBSP}g` },
      { name: "Calcium chloride", amount: `1${NBSP}g` },
      { name: "Epsom salt", amount: `2${NBSP}g` },
    ]);
  });

  it("counts one pack per yeast line and merges the same yeast", () => {
    const ref = { kind: "catalog", id: "us-05" } as const;
    const list = make({ yeasts: [yeast("a", "US-05", ref), yeast("b", "US-05", ref), yeast("c", "Kveik")] });
    expect(rows(list, "Yeast")).toEqual([
      { name: "US-05", amount: `2${NBSP}packs` },
      { name: "Kveik", amount: `1${NBSP}pack` },
    ]);
  });

  it("treats a recipe saved before water existed as having no salts", () => {
    const old = { ...make({ hops: [hop("a", "Cascade", 10)] }) } as Partial<RecipeBody>;
    delete old.water;
    expect(buildShoppingList(old as RecipeBody).map((group) => group.title)).toEqual(["Hops"]);
  });

  it("drops rows that round to zero and trims names", () => {
    const base = newRecipeBody("Ale");
    const list = make({
      hops: [hop("a", "Tiny", 0.3), hop("b", " Cascade ", 5)],
      fermentables: [malt("a", "Dust", 0.0004)],
      water: { ...base.water, mashSalts: { ...base.water.mashSalts, gypsum: 0.004 } },
    });
    expect(buildShoppingList(list)).toEqual([{ title: "Hops", rows: [{ name: "Cascade", amount: `5${NBSP}g` }] }]);
  });

  it("shows 1 kg instead of 1000 g at the boundary", () => {
    expect(rows(make({ fermentables: [malt("a", "Pale", 0.9996)] }), "Fermentables")).toEqual([{ name: "Pale", amount: `1${NBSP}kg` }]);
  });

  it("omits empty groups and keeps the group order", () => {
    expect(buildShoppingList(newRecipeBody("Ale"))).toEqual([]);
    const list = make({ yeasts: [yeast("a", "Kveik")], fermentables: [malt("a", "Pale", 2)] });
    expect(buildShoppingList(list).map((group) => group.title)).toEqual(["Fermentables", "Yeast"]);
  });
});

const misc = (id: string, name: string, amount: number, unit: MiscLine["unit"] = "g"): MiscLine => ({
  id, name, amount, unit, stage: "boil", timeMin: null, notes: "",
});

describe("buildShoppingList misc", () => {
  it("merges case-insensitively with trimming and keeps the first trimmed name", () => {
    expect(rows(make({ misc: [misc("a", " Irish moss ", 1), misc("b", "irish MOSS", 2)] }), "Misc")).toEqual([{ name: "Irish moss", amount: `3${NBSP}g` }]);
  });

  it("keeps the same name in different units apart, in first-appearance order", () => {
    expect(rows(make({ misc: [misc("a", "Salt", 1), misc("b", "Zest", 2, "each"), misc("c", "Salt", 1, "kg")] }), "Misc")).toEqual([
      { name: "Salt", amount: `1${NBSP}g` },
      { name: "Zest", amount: `2${NBSP}each` },
      { name: "Salt", amount: `1${NBSP}kg` },
    ]);
  });

  it("sums to 2 dp", () => {
    expect(rows(make({ misc: [misc("a", "Moss", 0.1), misc("b", "Moss", 0.2)] }), "Misc")).toEqual([{ name: "Moss", amount: `0.3${NBSP}g` }]);
  });

  it("never shows a positive amount as 0", () => {
    const list = make({ misc: [misc("a", "Yeast nutrient", 0.004), misc("b", "Salt", 0.005, "kg"), misc("c", "Moss", 0.0049, "g")] });
    expect(rows(list, "Misc")).toEqual([
      { name: "Yeast nutrient", amount: `0.004${NBSP}g` },
      { name: "Salt", amount: `0.005${NBSP}kg` },
      { name: "Moss", amount: `0.0049${NBSP}g` },
    ]);
    expect(shoppingListText(buildShoppingList(list))).toContain(`Yeast nutrient: 0.004${NBSP}g`);
  });

  it("never uses exponent notation for tiny amounts", () => {
    const list = make({ misc: [misc("a", "Dust", 0.0000001), misc("b", "Speck", 0.00000123, "kg")] });
    expect(rows(list, "Misc")).toEqual([
      { name: "Dust", amount: `0.0000001${NBSP}g` },
      { name: "Speck", amount: `0.0000012${NBSP}kg` },
    ]);
    expect(rows(make({ misc: [misc("c", "Atom", 1e-100)] }), "Misc")).toEqual([{ name: "Atom", amount: `0.${"0".repeat(99)}1${NBSP}g` }]);
  });

  it("is the last group and absent without misc", () => {
    const list = make({ fermentables: [malt("a", "Pale", 5)], misc: [misc("a", "Moss", 1)] });
    expect(buildShoppingList(list).map((group) => group.title)).toEqual(["Fermentables", "Misc"]);
    expect(buildShoppingList(make({ fermentables: [malt("a", "Pale", 5)] })).map((group) => group.title)).toEqual(["Fermentables"]);
  });

  it("appears as the last block of the copied text", () => {
    const list = make({ fermentables: [malt("a", "Pale", 5)], misc: [misc("a", "Moss", 1)] });
    expect(shoppingListText(buildShoppingList(list)).endsWith(`\n\nMisc\nMoss: 1${NBSP}g`)).toBe(true);
  });
});

describe("shoppingListText", () => {
  it("writes a heading and one name: amount row per line with blank lines between groups", () => {
    const list = make({ fermentables: [malt("a", "Pale", 5)], hops: [hop("a", "Cascade", 30.4)] });
    expect(shoppingListText(buildShoppingList(list))).toBe(`Fermentables\nPale: 5${NBSP}kg\n\nHops\nCascade: 30${NBSP}g`);
  });

  it("prints each addition indented two spaces under its hop and leaves other rows alone", () => {
    const list = make({ fermentables: [malt("a", "Pale", 5)], hops: [hop("a", "Cascade", 10), hop("b", "Cascade", 10, undefined, "dryHop"), hop("c", "Saaz", 4)] });
    expect(shoppingListText(buildShoppingList(list))).toBe(
      `Fermentables\nPale: 5${NBSP}kg\n\nHops\nCascade: 20${NBSP}g\n  Boil${NBSP}60${NBSP}min: 10${NBSP}g\n  Dry hop: 10${NBSP}g\nSaaz: 4${NBSP}g`,
    );
  });

  it("is empty for an empty list", () => {
    expect(shoppingListText([])).toBe("");
  });
});

describe("buildShoppingList raw amounts", () => {
  it("shows kg to 2 dp, misc to 1 dp and whole yeast packs", () => {
    const list = make({
      fermentables: [malt("a", "Pale", 0.28997861320378865), malt("b", "Base", 3.06)],
      misc: [misc("m", "Moss", 0.28997861320378865, "g")],
      yeasts: [yeast("y", "US-05")],
    });
    expect(rows(list, "Fermentables")).toEqual([
      { name: "Pale", amount: `290${NBSP}g` },
      { name: "Base", amount: `3.06${NBSP}kg` },
    ]);
    expect(rows(list, "Misc")).toEqual([{ name: "Moss", amount: `0.3${NBSP}g` }]);
    expect(rows(list, "Yeast")).toEqual([{ name: "US-05", amount: `1${NBSP}pack` }]);
    expect(shoppingListText(buildShoppingList(list))).not.toMatch(/\d\.\d{3,}/);
  });
});
