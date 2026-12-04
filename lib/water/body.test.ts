import { calculateWater } from "@krausenbrew/brew-calc";
import { describe, expect, it } from "vitest";
import { FIELDS, parseInput, toEngineSource, validName, validateBody, type WaterProfileBody } from "./body";

const TAP: WaterProfileBody = {
  calciumPpm: 50,
  magnesiumPpm: 10,
  sodiumPpm: 15,
  chloridePpm: 30,
  sulfatePpm: 40,
  bicarbonatePpm: 122,
};

describe("validateBody", () => {
  it("accepts a profile and drops unknown keys", () => {
    expect(validateBody(TAP)).toEqual({ ok: true, body: TAP });
    expect(validateBody({ ...TAP, acid: 3 })).toEqual({ ok: true, body: TAP });
  });

  it.each(FIELDS)("accepts 0 and 1000 and rejects -0.01 and 1000.01 for %s", (field) => {
    expect(validateBody({ ...TAP, [field]: 0 }).ok).toBe(true);
    expect(validateBody({ ...TAP, [field]: 1000 }).ok).toBe(true);
    expect(validateBody({ ...TAP, [field]: -0.01 })).toEqual({ ok: false, errors: { [field]: true } });
    expect(validateBody({ ...TAP, [field]: 1000.01 })).toEqual({ ok: false, errors: { [field]: true } });
  });

  it.each(FIELDS)("rejects a missing, string, NaN or infinite %s", (field) => {
    for (const input of [{ ...TAP, [field]: undefined }, { ...TAP, [field]: "50" }, { ...TAP, [field]: NaN }, { ...TAP, [field]: Infinity }]) {
      expect(validateBody(input)).toEqual({ ok: false, errors: { [field]: true } });
    }
  });

  it("rejects non-objects", () => {
    for (const input of [null, undefined, [], "x", 4]) expect(validateBody(input).ok).toBe(false);
  });
});

describe("names and input text", () => {
  it("accepts 1 to 100 characters that are not blank", () => {
    expect(validName("Tap")).toBe(true);
    expect(validName("x".repeat(100))).toBe(true);
    expect(validName("x".repeat(101))).toBe(false);
    expect(validName("   ")).toBe(false);
    expect(validName(4)).toBe(false);
  });

  it("parses decimals with a comma or a point and rejects text", () => {
    expect(parseInput("12,5")).toBe(12.5);
    expect(parseInput(" 7 ")).toBe(7);
    expect(parseInput("")).toBeNull();
    expect(parseInput("1e3")).toBeNull();
    expect(parseInput("abc")).toBeNull();
  });
});

describe("toEngineSource", () => {
  it("converts bicarbonate to alkalinity as CaCO3 and keeps the other ions", () => {
    const source = toEngineSource(TAP);
    expect(source.alkalinityPpmAsCaCO3).toBeCloseTo(100, 10);
    expect(source).toMatchObject({ calciumPpm: 50, magnesiumPpm: 10, sodiumPpm: 15, chloridePpm: 30, sulfatePpm: 40 });
  });

  it("gives back the stored bicarbonate through the engine with no salts", () => {
    const none = { gypsum: 0, calciumChloride: 0, epsomSalt: 0, canningSalt: 0, bakingSoda: 0, slakedLime: 0 };
    const { mash } = calculateWater({ source: toEngineSource(TAP), mashSalts: none, spargeSalts: none, mashVolumeL: 20, spargeVolumeL: 10 });
    expect(mash.bicarbonatePpm).toBeCloseTo(TAP.bicarbonatePpm, 10);
  });
});
