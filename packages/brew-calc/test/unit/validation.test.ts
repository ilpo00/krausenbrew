import { describe, expect, it } from "vitest";
import { validateFermentable, validateHop, validateYeast } from "../../src/index";

const MALT = { potentialPpg: 37, colourLovibond: 2, fermentable: true };

describe("validateFermentable", () => {
  it("accepts a valid fermentable and ignores extra fields", () => {
    expect(validateFermentable(MALT)).toEqual([]);
    expect(validateFermentable({ ...MALT, name: "Pilsner", massKg: 5 })).toEqual([]);
    expect(validateFermentable({ potentialPpg: 0, colourLovibond: 0, fermentable: false })).toEqual([]);
    expect(validateFermentable({ potentialPpg: 50, colourLovibond: 600, fermentable: true })).toEqual([]);
  });

  it.each([
    [{ ...MALT, potentialPpg: 51 }, "potentialPpg"],
    [{ ...MALT, potentialPpg: -1 }, "potentialPpg"],
    [{ ...MALT, colourLovibond: 601 }, "colourLovibond"],
    [{ ...MALT, colourLovibond: Number.NaN }, "colourLovibond"],
    [{ ...MALT, potentialPpg: Infinity }, "potentialPpg"],
    [{ ...MALT, potentialPpg: "37" }, "potentialPpg"],
    [{ potentialPpg: 37, fermentable: true }, "colourLovibond"],
    [{ ...MALT, fermentable: "yes" }, "fermentable"],
  ])("rejects %j on %s", (value, field) => {
    expect(validateFermentable(value).map((p) => p.field)).toEqual([field]);
  });

  it("rejects values that are not objects", () => {
    for (const value of [null, undefined, 5, "malt", []]) expect(validateFermentable(value)).toHaveLength(1);
  });
});

describe("validateHop", () => {
  it("accepts alpha acid above 0 and up to 30", () => {
    expect(validateHop({ alphaAcidPercent: 5.5 })).toEqual([]);
    expect(validateHop({ alphaAcidPercent: 30 })).toEqual([]);
  });

  it.each([0, -1, 30.1, Number.NaN, "12", null])("rejects alpha acid %j", (alphaAcidPercent) => {
    expect(validateHop({ alphaAcidPercent }).map((p) => p.field)).toEqual(["alphaAcidPercent"]);
  });

  it("rejects a missing field and a non-object", () => {
    expect(validateHop({}).map((p) => p.field)).toEqual(["alphaAcidPercent"]);
    expect(validateHop(null)).toHaveLength(1);
  });
});

describe("validateYeast", () => {
  it("accepts attenuation above 0 and up to 1", () => {
    expect(validateYeast({ attenuation: 0.75 })).toEqual([]);
    expect(validateYeast({ attenuation: 1 })).toEqual([]);
  });

  it.each([0, -0.1, 1.2, 75, Number.NaN, "0.75"])("rejects attenuation %j", (attenuation) => {
    expect(validateYeast({ attenuation }).map((p) => p.field)).toEqual(["attenuation"]);
  });

  it("rejects a missing field and a non-object", () => {
    expect(validateYeast({}).map((p) => p.field)).toEqual(["attenuation"]);
    expect(validateYeast([])).toHaveLength(1);
  });
});
