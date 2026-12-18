import { starters } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import { PRESET } from "../equipment/preset";
import { MISC_AMOUNT_MAX, type MiscLine, type RecipeBody } from "./body";
import { computeNumbers } from "./calc";
import { LIMITS } from "./fields";
import { scaleBodyToBatch } from "./scale";
import { starterToBody } from "./starter";

const citra = () => starterToBody(starters.find((starter) => starter.slug === "citra-pale-ale")!);

const misc = (amount: number): MiscLine => ({ id: "m1", name: "Whirlfloc", amount, unit: "g", stage: "boil", timeMin: 10, notes: "" });

describe("scaleBodyToBatch", () => {
  it("multiplies every fermentable, hop and misc amount by new over old and leaves the rest", () => {
    const body: RecipeBody = { ...citra(), misc: [misc(2)] };
    const scaled = scaleBodyToBatch(body, 20);
    const factor = 20 / body.batchSizeL;
    expect(scaled.batchSizeL).toBe(20);
    scaled.fermentables.forEach((line, index) => {
      expect(line.massKg).toBe(Number((body.fermentables[index].massKg * factor).toFixed(2)));
      expect({ ...line, massKg: 0 }).toEqual({ ...body.fermentables[index], massKg: 0 });
    });
    scaled.hops.forEach((line, index) => {
      expect(line.massG).toBe(Number((body.hops[index].massG * factor).toFixed(1)));
      expect({ ...line, massG: 0 }).toEqual({ ...body.hops[index], massG: 0 });
    });
    expect(scaled.misc![0].amount).toBe(Number((2 * factor).toFixed(1)));
    expect({ ...scaled.misc![0], amount: 0 }).toEqual({ ...body.misc![0], amount: 0 });
    expect({ ...scaled, fermentables: [], hops: [], misc: [], batchSizeL: 0 }).toEqual({ ...body, fermentables: [], hops: [], misc: [], batchSizeL: 0 });
  });

  it("keeps the OG of the Citra pale ale starter within 0.001 from 23 L to 20 L", () => {
    const body = citra();
    expect(body.batchSizeL).toBe(23);
    const before = computeNumbers(body, PRESET)!;
    const after = computeNumbers(scaleBodyToBatch(body, 20), PRESET)!;
    expect(Math.abs(after.og - before.og)).toBeLessThan(0.001);
  });

  it("caps amounts at their limits and keeps tiny positive amounts above 0", () => {
    const base = citra();
    const body: RecipeBody = {
      ...base,
      fermentables: base.fermentables.map((line) => ({ ...line, massKg: 900 })),
      hops: base.hops.map((line) => ({ ...line, massG: 4000 })),
      misc: [misc(900), misc(1e-6)],
    };
    const up = scaleBodyToBatch(body, body.batchSizeL * 2);
    expect(up.fermentables.every((line) => line.massKg <= LIMITS.massKg.max)).toBe(true);
    expect(up.fermentables.some((line) => line.massKg === LIMITS.massKg.max)).toBe(true);
    expect(up.hops.some((line) => line.massG === LIMITS.massG.max)).toBe(true);
    expect(up.misc![0].amount).toBe(MISC_AMOUNT_MAX);
    const down = scaleBodyToBatch(body, 0.5);
    expect(down.misc![1].amount).toBeGreaterThan(0);
    expect(down.fermentables.every((line) => line.massKg > 0)).toBe(true);
  });

  it("rounds fermentables to 2 dp, hops and misc to 1 dp and keeps OG and IBU within display precision", () => {
    const body: RecipeBody = { ...citra(), misc: [misc(2)] };
    const scaled = scaleBodyToBatch(body, 17.3);
    const decimals = (value: number) => (String(value).split(".")[1] ?? "").length;
    expect(scaled.fermentables.every((line) => decimals(line.massKg) <= 2)).toBe(true);
    expect(scaled.hops.every((line) => decimals(line.massG) <= 1)).toBe(true);
    expect(scaled.misc!.every((line) => decimals(line.amount) <= 1)).toBe(true);
    const factor = 17.3 / body.batchSizeL;
    const exact: RecipeBody = {
      ...scaled,
      fermentables: body.fermentables.map((line) => ({ ...line, massKg: line.massKg * factor })),
      hops: body.hops.map((line) => ({ ...line, massG: line.massG * factor })),
    };
    const rounded = computeNumbers(scaled, PRESET)!;
    const unrounded = computeNumbers(exact, PRESET)!;
    expect(Math.abs(rounded.og - unrounded.og)).toBeLessThanOrEqual(0.001);
    expect(Math.abs(rounded.ibu - unrounded.ibu)).toBeLessThanOrEqual(0.1);
  });
});
