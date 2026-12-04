import { describe, expect, it } from "vitest";
import { checkIngredient, checkIngredientTexts, fromDisplay, parseField, toDisplay } from "./body";
import { ebcToLovibond, lovibondToEbc } from "./colour";

const MALT = { potentialPpg: 37, colourLovibond: 2, fermentable: true };

describe("checkIngredient", () => {
  it("accepts each kind and keeps only the engine fields", () => {
    expect(checkIngredient("fermentable", " Pilsner ", { ...MALT, extra: 1 })).toEqual({ ok: true, name: "Pilsner", kind: "fermentable", body: MALT });
    expect(checkIngredient("hop", "Own hop", { alphaAcidPercent: 12 })).toEqual({ ok: true, name: "Own hop", kind: "hop", body: { alphaAcidPercent: 12 } });
    expect(checkIngredient("yeast", "Own yeast", { attenuation: 0.75 })).toEqual({ ok: true, name: "Own yeast", kind: "yeast", body: { attenuation: 0.75 } });
  });

  it("reuses the engine ranges", () => {
    expect(checkIngredient("yeast", "Y", { attenuation: 1.2 })).toEqual({ ok: false, errors: { attenuation: "range" } });
    expect(checkIngredient("hop", "H", { alphaAcidPercent: 0 })).toEqual({ ok: false, errors: { alphaAcidPercent: "range" } });
    expect(checkIngredient("fermentable", "F", { ...MALT, potentialPpg: 51 })).toEqual({ ok: false, errors: { potentialPpg: "range" } });
    expect(checkIngredient("fermentable", "F", { ...MALT, fermentable: "yes" })).toEqual({ ok: false, errors: { fermentable: "range" } });
  });

  it("rejects a bad name, an unknown kind and a non-object body", () => {
    expect(checkIngredient("hop", "  ", { alphaAcidPercent: 5 }).ok).toBe(false);
    expect(checkIngredient("hop", "x".repeat(101), { alphaAcidPercent: 5 }).ok).toBe(false);
    expect(checkIngredient("misc", "x", {})).toMatchObject({ ok: false });
    expect(checkIngredient("hop", "x", null)).toEqual({ ok: false, errors: { alphaAcidPercent: "range" } });
  });
});

describe("display conversion", () => {
  it("converts colour between EBC and degrees Lovibond with the engine factor 1.97", () => {
    expect(lovibondToEbc(1)).toBe(1.97);
    expect(ebcToLovibond(1.97)).toBe(1);
    expect(toDisplay("colourLovibond", 600)).toBe(1182);
    expect(fromDisplay("colourLovibond", 1182)).toBe(600);
    expect(fromDisplay("colourLovibond", toDisplay("colourLovibond", 2.5))).toBe(2.5);
  });

  it("converts attenuation between percent and a fraction", () => {
    expect(toDisplay("attenuation", 0.75)).toBe(75);
    expect(fromDisplay("attenuation", 75)).toBe(0.75);
    expect(parseField("attenuation", "120")).toBe(1.2);
    expect(parseField("potentialPpg", "37,5")).toBe(37.5);
    expect(parseField("potentialPpg", "abc")).toBeNull();
    expect(parseField("potentialPpg", "")).toBeNull();
  });
});

describe("checkIngredientTexts", () => {
  it("rejects attenuation of 120 % and reports it first in rendered order", () => {
    const result = checkIngredientTexts("yeast", "Own yeast", { attenuation: "120" }, true);
    expect(result.errors).toEqual({ attenuation: "range" });
    expect(result.order.find((field) => result.errors[field])).toBe("attenuation");
  });

  it("orders the name before the numeric fields", () => {
    const result = checkIngredientTexts("fermentable", "", { potentialPpg: "99", colourLovibond: "x" }, true);
    expect(result.errors).toEqual({ name: "range", potentialPpg: "range", colourLovibond: "number" });
    expect(result.order).toEqual(["name", "potentialPpg", "colourLovibond"]);
    expect(result.order.find((field) => result.errors[field])).toBe("name");
  });

  it("converts EBC input to the engine's degrees Lovibond", () => {
    const result = checkIngredientTexts("fermentable", "Malt", { potentialPpg: "37", colourLovibond: "3.94" }, false);
    expect(result.errors).toEqual({});
    expect(result.body).toEqual({ potentialPpg: 37, colourLovibond: 2, fermentable: false });
  });

  it("flags colour above the engine maximum, expressed in EBC", () => {
    expect(checkIngredientTexts("fermentable", "M", { potentialPpg: "37", colourLovibond: "1183" }, true).errors).toEqual({
      colourLovibond: "range",
    });
    expect(checkIngredientTexts("fermentable", "M", { potentialPpg: "37", colourLovibond: "1182" }, true).errors).toEqual({});
  });
});

describe("colour rounding", () => {
  it("rounds half up to one decimal and always shows one decimal", async () => {
    const { oneDecimal, round } = await import("./colour");
    expect(oneDecimal(lovibondToEbc(5))).toBe("9.9");
    expect(oneDecimal(lovibondToEbc(1))).toBe("2.0");
    expect(oneDecimal(2)).toBe("2.0");
    expect(round(1.005, 2)).toBe(1.01);
  });
});
