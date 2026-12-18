import { describe, expect, it } from "vitest";
import { newRecipeBody, type RecipeBody } from "./body";
import { compareBodies, conflictFromRevision, hasDifferences, normalise, validConflict, type Names } from "./compare";

const NBSP = " ";
const names: Names = {
  style: (id) => (id === null ? "None" : `style ${id}`),
  equipment: (id) => (id === null ? "None" : `kit ${id}`),
  waterProfile: (id) => (id === null ? "None" : `water ${id}`),
};

function base(): RecipeBody {
  return {
    ...newRecipeBody("Pale ale"),
    fermentables: [{ id: "f1", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true }],
    hops: [{ id: "h1", name: "Cascade", form: "pellet", massG: 30, alphaAcidPercent: 6, use: "boil", timeMin: 60, temperatureC: null }],
    yeasts: [{ id: "y1", name: "US-05", attenuation: 0.8 }],
    misc: [{ id: "m1", name: "Whirlfloc", amount: 1, unit: "each", stage: "boil", timeMin: 10, notes: "" }],
  };
}

const compare = (other: RecipeBody) => compareBodies(base(), other, names);

describe("compareBodies", () => {
  it("reports no differences for identical bodies, ignoring missing optional sections", () => {
    const result = compare(base());
    expect(hasDifferences(result)).toBe(false);
    const bare: Partial<RecipeBody> = base();
    delete bare.misc;
    delete bare.mashSteps;
    expect(hasDifferences(compareBodies(bare as RecipeBody, normalise(bare as RecipeBody), names))).toBe(false);
  });

  it("reports each changed setting with both values", () => {
    const other = { ...base(), name: "Other", styleId: "s2", equipmentProfileId: "e2", batchSizeL: 20, boilTimeMin: 90 };
    expect(compare(other).settings).toEqual([
      { field: "Name", yours: "Pale ale", other: "Other" },
      { field: "Style", yours: "None", other: "style s2" },
      { field: "Equipment", yours: "None", other: "kit e2" },
      { field: "Batch size", yours: `23${NBSP}L`, other: `20${NBSP}L` },
      { field: "Boil time", yours: `60${NBSP}min`, other: `90${NBSP}min` },
    ]);
  });

  it("reports a line present on one side only, with a readable label", () => {
    const withExtra = { ...base(), hops: [...base().hops, { ...base().hops[0], id: "h2", name: "Citra", massG: 20 }] };
    expect(compareBodies(withExtra, base(), names).lines.hops).toEqual([
      { id: "h2", label: `Citra, 20${NBSP}g, boil`, kind: "only-yours", changes: [] },
    ]);
    expect(compare(withExtra).lines.hops).toEqual([{ id: "h2", label: `Citra, 20${NBSP}g, boil`, kind: "only-other", changes: [] }]);
  });

  it("reports a single changed field of a line with both values, for every line kind", () => {
    const other = base();
    other.fermentables = [{ ...other.fermentables[0], massKg: 4 }];
    other.hops = [{ ...other.hops[0], timeMin: 30 }];
    other.yeasts = [{ ...other.yeasts[0], attenuation: 0.75 }];
    other.misc = [{ ...other.misc![0], amount: 2 }];
    const { lines } = compare(other);
    expect(lines.fermentables).toEqual([
      { id: "f1", label: `Pale malt, 5${NBSP}kg, mash`, kind: "changed", changes: [{ field: "Amount", yours: `5${NBSP}kg`, other: `4${NBSP}kg` }] },
    ]);
    expect(lines.hops[0].changes).toEqual([{ field: "Time", yours: `60${NBSP}min`, other: `30${NBSP}min` }]);
    expect(lines.yeasts[0].changes).toEqual([{ field: "Attenuation", yours: `80${NBSP}%`, other: `75${NBSP}%` }]);
    expect(lines.misc[0].changes).toEqual([{ field: "Amount", yours: `1${NBSP}each`, other: `2${NBSP}each` }]);
  });

  it("matches lines by id, so a renamed line is one change and not an add and a remove", () => {
    const other = base();
    other.hops = [{ ...other.hops[0], name: "Centennial" }];
    expect(compare(other).lines.hops.map((line) => line.kind)).toEqual(["changed"]);
  });
});

describe("compareBodies water and steps", () => {
  it("reports a changed mash salt, a sparge salt and the water profiles with NBSP units", () => {
    const other = base();
    other.water = {
      sourceProfileId: "w1",
      targetProfileId: "w2",
      mashSalts: { ...other.water.mashSalts, gypsum: 2.5 },
      spargeSalts: { ...other.water.spargeSalts, calciumChloride: 0.001 },
    };
    expect(compare(other).water).toEqual([
      { field: "Source water", yours: "None", other: "water w1" },
      { field: "Target water", yours: "None", other: "water w2" },
      { field: "Mash gypsum", yours: `0${NBSP}g`, other: `2.5${NBSP}g` },
      { field: "Sparge calcium chloride", yours: `0${NBSP}g`, other: `0.001${NBSP}g` },
    ]);
  });

  it("reports an added, removed and changed mash step", () => {
    const yours = base();
    yours.mashSteps = [
      { id: "a", temperatureC: 66, timeMin: 60 },
      { id: "b", temperatureC: 72, timeMin: null },
    ];
    const other = base();
    other.mashSteps = [
      { id: "a", temperatureC: 64, timeMin: 60 },
      { id: "c", temperatureC: 78, timeMin: 10 },
    ];
    expect(compareBodies(yours, other, names).lines.mashSteps).toEqual([
      {
        id: "a",
        label: `66${NBSP}°C, 60${NBSP}min`,
        kind: "changed",
        changes: [{ field: "Temperature", yours: `66${NBSP}°C`, other: `64${NBSP}°C` }],
      },
      { id: "b", label: `72${NBSP}°C`, kind: "only-yours", changes: [] },
      { id: "c", label: `78${NBSP}°C, 10${NBSP}min`, kind: "only-other", changes: [] },
    ]);
  });

  it("reports an added, removed and changed fermentation step", () => {
    const yours = base();
    yours.fermentationSteps = [
      { id: "a", name: "Primary", temperatureC: 19, days: 10 },
      { id: "b", name: "Cold crash", temperatureC: 2, days: 2 },
    ];
    const other = base();
    other.fermentationSteps = [
      { id: "a", name: "Primary", temperatureC: 19, days: 14 },
      { id: "c", name: "Diacetyl rest", temperatureC: 21, days: 1 },
    ];
    expect(compareBodies(yours, other, names).lines.fermentationSteps).toEqual([
      {
        id: "a",
        label: `Primary, 19${NBSP}°C, 10${NBSP}days`,
        kind: "changed",
        changes: [{ field: "Days", yours: `10${NBSP}days`, other: `14${NBSP}days` }],
      },
      { id: "b", label: `Cold crash, 2${NBSP}°C, 2${NBSP}days`, kind: "only-yours", changes: [] },
      { id: "c", label: `Diacetyl rest, 21${NBSP}°C, 1${NBSP}days`, kind: "only-other", changes: [] },
    ]);
  });

  it("reports no differences when only taste, notes or clone fields differ", () => {
    const other = { ...base(), notes: "Dry hop late", taste: { body: 4 }, clone: true, cloneOf: "Pilsner Urquell" };
    expect(hasDifferences(compare(other))).toBe(false);
  });
});

describe("conflict revision eligibility", () => {
  const revision = (version: number, body: unknown = base()) => ({ version, body });

  it("yields the revision body when the recipe is one version past it", () => {
    expect(conflictFromRevision(5, revision(4))).toEqual({ version: 4, body: normalise(base()) });
  });

  it("yields nothing once a later save exists, or when there is no revision", () => {
    expect(conflictFromRevision(6, revision(4))).toBeNull();
    expect(conflictFromRevision(4, revision(4))).toBeNull();
    expect(conflictFromRevision(5, null)).toBeNull();
  });

  it("yields nothing when the revision body is invalid", () => {
    expect(conflictFromRevision(5, revision(4, { name: 3 }))).toBeNull();
    expect(validConflict({ version: 4, body: "x" })).toBeNull();
  });
});

describe("compareBodies amounts", () => {
  it("rounds ingredient amounts like the editor", () => {
    const other = base();
    other.fermentables = [{ ...other.fermentables[0], massKg: 0.28997861320378865 }];
    other.misc = [{ ...other.misc![0], amount: 0.28997861320378865 }];
    const { lines } = compare(other);
    expect(lines.fermentables[0].changes).toEqual([{ field: "Amount", yours: `5${NBSP}kg`, other: `0.29${NBSP}kg` }]);
    expect(lines.misc[0].changes[0].other).toBe(`0.3${NBSP}each`);
  });
});
