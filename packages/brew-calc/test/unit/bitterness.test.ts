import { describe, expect, it } from "vitest";
import { tinsethHopIbu, type Hop } from "../../src/index";

const hop = (over: Partial<Hop>): Hop => ({
  form: "leaf",
  massG: 50,
  alphaAcidPercent: 13.3,
  use: "boil",
  timeMin: 60,
  temperatureC: null,
  ...over,
});

describe("Tinseth", () => {
  it("reproduces the Grainfather article worked example (GF-DOC-IBU-01)", () => {
    const ibu = tinsethHopIbu(hop({}), 1.061, 30, 60);
    expect(Math.abs(ibu - 46.4)).toBeLessThan(0.5);
  });

  it("gives dry hops no bitterness", () => {
    expect(tinsethHopIbu(hop({ use: "dryHop" }), 1.05, 20, 60)).toBe(0);
  });

  it("uses 90 C for a hop stand without a temperature", () => {
    const base = tinsethHopIbu(hop({ timeMin: 20 }), 1.05, 20, 60);
    const stand = tinsethHopIbu(hop({ use: "hopStand", timeMin: 20 }), 1.05, 20, 60);
    expect(stand / base).toBeCloseTo(0.4907, 4);
  });
});
