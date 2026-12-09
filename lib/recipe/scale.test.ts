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
      expect(line.massKg).toBeCloseTo(body.fermentables[index].massKg * factor, 12);
      expect({ ...line, massKg: 0 }).toEqual({ ...body.fermentables[index], massKg: 0 });
    });
    scaled.hops.forEach((line, index) => {
      expect(line.massG).toBeCloseTo(body.hops[index].massG * factor, 12);
      expect({ ...line, massG: 0 }).toEqual({ ...body.hops[index], massG: 0 });
    });
    expect(scaled.misc![0].amount).toBeCloseTo(2 * factor, 12);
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
});
