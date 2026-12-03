import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mashVolume, preBoilVolume, spargeVolume, strikeTemperature } from "../../src/index";

describe("volumes (GF-DOC-VOL-01/02)", () => {
  it("mash volume for 5 kg at 2.7 L/kg with 3.5 L dead space is 17 L", () => {
    const mash = mashVolume(5, { mashRatioLPerKg: 2.7, mashDeadSpaceL: 3.5 });
    expect(mash).toBeCloseTo(17, 1);
  });

  it("pre-boil volume for 23 L batch, 2 L losses, 60 min at 3 L/h is 28 L", () => {
    expect(preBoilVolume(23, 2, 3, 60)).toBeCloseTo(28, 1);
  });

  it("sparge volume is 15 L with 0.8 L/kg absorption", () => {
    const mash = mashVolume(5, { mashRatioLPerKg: 2.7, mashDeadSpaceL: 3.5 });
    expect(spargeVolume(28, mash, 5, 0.8)).toBeCloseTo(15, 1);
  });
});

describe("strike temperature", () => {
  it.each([
    { target: 67, grain: 20, ratio: 2.7, expected: 74.14 },
    { target: 65, grain: 18, ratio: 3, expected: 71.42 },
    { target: 68, grain: 22, ratio: 2.5, expected: 75.54 },
  ])("target $target C, grain $grain C, $ratio L/kg gives $expected C", (c) => {
    expect(Math.abs(strikeTemperature(c.target, c.grain, c.ratio) - c.expected)).toBeLessThan(0.5);
  });

  it("documents that Grainfather is not the oracle", () => {
    const source = readFileSync(join(import.meta.dirname, "../../src/volumes.ts"), "utf8");
    const doc = source.slice(0, source.indexOf("export function strikeTemperature"));
    expect(doc.slice(doc.lastIndexOf("/**"))).toContain("Grainfather is not the oracle");
  });
});
