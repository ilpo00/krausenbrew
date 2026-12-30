import { describe, expect, it } from "vitest";
import { calculateWater, suggestSalts, type SaltGrams, type SuggestedSalt } from "../src";

const source = { calciumPpm: 10, magnesiumPpm: 3, sodiumPpm: 8, chloridePpm: 10, sulfatePpm: 12, alkalinityPpmAsCaCO3: 30 };
const salts: SuggestedSalt[] = ["gypsum", "calciumChloride", "epsomSalt", "canningSalt", "bakingSoda"];
const none: SaltGrams = { gypsum: 0, calciumChloride: 0, epsomSalt: 0, canningSalt: 0, bakingSoda: 0, slakedLime: 0 };
const water = (grams: SaltGrams) =>
  calculateWater({ source, mashSalts: grams, spargeSalts: none, mashVolumeL: 20, spargeVolumeL: 10 }).mash;

describe("suggestSalts", () => {
  it("finds back the salts that made a target water", () => {
    const made = { ...none, gypsum: 4, calciumChloride: 2 };
    const goal = water(made);
    const found = suggestSalts({ source, target: goal, volumeL: 20, salts });
    expect(found.gypsum).toBeCloseTo(4, 0);
    expect(found.calciumChloride).toBeCloseTo(2, 0);
    expect(water(found).sulfatePpm).toBeCloseTo(goal.sulfatePpm, -1);
    expect(water(found).chloridePpm).toBeCloseTo(goal.chloridePpm, -1);
  });

  it("adds nothing when the source is already above every target, with no volume, or with no targets", () => {
    const low = { calciumPpm: 0, chloridePpm: 0, sulfatePpm: 0 };
    expect(suggestSalts({ source, target: low, volumeL: 20, salts })).toEqual(none);
    expect(suggestSalts({ source, target: { sulfatePpm: 200 }, volumeL: 0, salts })).toEqual(none);
    expect(suggestSalts({ source, target: {}, volumeL: 20, salts })).toEqual(none);
  });

  it("uses only the salts it is given", () => {
    const found = suggestSalts({ source, target: { sulfatePpm: 200 }, volumeL: 20, salts: ["epsomSalt"] });
    expect(found.gypsum).toBe(0);
    expect(found.epsomSalt).toBeGreaterThan(0);
  });
});
