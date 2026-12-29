import { describe, expect, it } from "vitest";
import { FIELDS, fromDisplay, parseInput, toDisplay, toEngineEquipment, validName, validateBody } from "./body";
import { PRESET } from "./preset";
import { previewVolumes, sampleRecipe } from "./preview";
import { calculateRecipe } from "@krausenbrew/brew-calc";

describe("validateBody", () => {
  it("accepts the preset", () => {
    expect(validateBody(PRESET)).toEqual({ ok: true, body: PRESET });
  });

  it("drops keys that are not part of the body", () => {
    const checked = validateBody({ ...PRESET, kettleDiameter: 45 });
    expect(checked).toEqual({ ok: true, body: PRESET });
  });

  it.each([
    ["boilOffLPerHour", -1],
    ["lossesL", -0.1],
    ["mashDeadSpaceL", -1],
    ["grainAbsorptionLPerKg", -1],
    ["batchSizeL", 0],
    ["batchSizeL", -5],
    ["mashRatioLPerKg", 0],
    ["efficiency", 0],
    ["efficiency", 1.01],
    ["efficiency", -0.1],
    ["batchSizeL", 1001],
    ["lossesL", 101],
    ["boilOffLPerHour", 101],
    ["mashDeadSpaceL", 101],
    ["mashRatioLPerKg", 21],
    ["grainAbsorptionLPerKg", 5.1],
    ["batchSizeL", 1e300],
    ["batchSizeL", "23"],
    ["batchSizeL", Number.NaN],
    ["batchSizeL", Number.POSITIVE_INFINITY],
    ["batchSizeL", null],
  ])("rejects %s = %s", (field, value) => {
    const checked = validateBody({ ...PRESET, [field]: value });
    expect(checked.ok).toBe(false);
    if (!checked.ok) expect(Object.keys(checked.errors)).toEqual([field]);
  });

  it.each([
    ["boilOffLPerHour", 0],
    ["lossesL", 0],
    ["efficiency", 1],
    ["mashRatioLPerKg", 0.1],
  ])("accepts %s = %s", (field, value) => {
    expect(validateBody({ ...PRESET, [field]: value }).ok).toBe(true);
  });

  it("rejects a missing field and non-objects", () => {
    const rest: Record<string, number> = { ...PRESET };
    delete rest.efficiency;
    expect(validateBody(rest).ok).toBe(false);
    for (const input of [null, undefined, [], "x", 5]) expect(validateBody(input).ok).toBe(false);
  });
});

describe("largest pre-boil volume", () => {
  const without = { ...PRESET };
  delete without.maxPreBoilL;

  it("is optional, and dropped when empty", () => {
    expect(validateBody(without)).toEqual({ ok: true, body: without });
    expect(validateBody({ ...PRESET, maxPreBoilL: null })).toEqual({ ok: true, body: without });
  });

  it.each([0, -1, 1001, "30", Number.NaN])("rejects %s", (value) => {
    const checked = validateBody({ ...PRESET, maxPreBoilL: value });
    expect(checked).toEqual({ ok: false, errors: { maxPreBoilL: true } });
  });
});

describe("percent and fraction", () => {
  it("round-trips efficiency exactly", () => {
    expect(toDisplay("efficiency", 0.794)).toBe(79.4);
    expect(fromDisplay("efficiency", 79.4)).toBe(0.794);
    for (let tenths = 1; tenths <= 1000; tenths++) {
      const percent = tenths / 10;
      expect(toDisplay("efficiency", fromDisplay("efficiency", percent))).toBe(percent);
    }
  });

  it("leaves other fields alone", () => {
    expect(toDisplay("boilOffLPerHour", 3.6)).toBe(3.6);
    expect(fromDisplay("boilOffLPerHour", 3.6)).toBe(3.6);
  });
});

describe("parseInput", () => {
  it("reads numbers, with a comma or a dot", () => {
    expect(parseInput("boilOffLPerHour", "3.0")).toBe(3);
    expect(parseInput("boilOffLPerHour", " 3,6 ")).toBe(3.6);
    expect(parseInput("efficiency", "79.4")).toBe(0.794);
    expect(parseInput("boilOffLPerHour", "-1")).toBe(-1);
  });

  it("returns null for anything else", () => {
    for (const text of ["", "abc", "1e3", "3.6 L", "--1", "."]) expect(parseInput("lossesL", text)).toBeNull();
  });
});

describe("toEngineEquipment", () => {
  it("maps the engine fields and nothing else", () => {
    expect(toEngineEquipment(PRESET)).toEqual({
      lossesL: 0.2,
      boilOffLPerHour: 3.6,
      mashRatioLPerKg: 2.7,
      mashDeadSpaceL: 7,
      grainAbsorptionLPerKg: 1.043,
    });
    expect(FIELDS).toHaveLength(7);
  });
});

describe("previewVolumes", () => {
  it("is the engine's volumes for the sample recipe", () => {
    const expected = calculateRecipe(sampleRecipe(PRESET), toEngineEquipment(PRESET)).volumes;
    expect(previewVolumes(PRESET)).toEqual(expected);
  });

  it("drops the pre-boil volume by 0.6 L for 0.6 L/h less boil-off", () => {
    const lower = previewVolumes({ ...PRESET, boilOffLPerHour: 3.0 });
    expect(previewVolumes(PRESET).preBoilL - lower.preBoilL).toBeCloseTo(0.6, 10);
  });
});

describe("validName", () => {
  it("accepts 1 to 100 characters", () => {
    expect(validName("Brew Monk 30L")).toBe(true);
    expect(validName("x".repeat(100))).toBe(true);
    expect(validName("x".repeat(101))).toBe(false);
    expect(validName("  ")).toBe(false);
    expect(validName(5)).toBe(false);
  });
});
