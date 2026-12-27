import { describe, expect, it } from "vitest";
import type { HopLine } from "./body";
import { dryHopSummary } from "./dry-hop-summary";

const hop = (id: string, use: HopLine["use"], massG: number): HopLine => ({
  id, name: "Hop", form: "pellet", massG, alphaAcidPercent: 6, use, timeMin: 0, temperatureC: null,
});

describe("dryHopSummary", () => {
  it("sums the dry-hop lines only and returns nothing without one", () => {
    const others = [hop("h1", "boil", 30), hop("h2", "hopStand", 50)];
    expect(dryHopSummary([...others, hop("h3", "dryHop", 80), hop("h4", "dryHop", 40)], 20)?.totalG).toBe(120);
    expect(dryHopSummary(others, 20, "American Pale Ale")).toBeNull();
    expect(dryHopSummary([], 20, "American Pale Ale")).toBeNull();
  });

  it.each([
    ["American Pale Ale", "pale-ipa", 20, 40, 160],
    ["American IPA", "pale-ipa", 23, 46, 184],
    ["Hazy IPA", "hazy-ipa", 20, 160, 400],
    ["German Pilsner", "lager", 23, 12, 46],
    ["Dry Stout", "dark", 19, 10, 38],
    ["American Wheat Beer", "wheat", 20, 40, 160],
    ["Something hoppy", "hoppy", 10.4, 21, 83],
  ])("gives %s the %s range at %s L", (style, family, litres, minG, maxG) => {
    expect(dryHopSummary([hop("h1", "dryHop", 100)], litres, style)?.range).toEqual({ family, minG, maxG });
  });

  it("never gives a bound of 0 for a tiny batch", () => {
    expect(dryHopSummary([hop("h1", "dryHop", 1)], 0.1, "Pilsner")?.range).toMatchObject({ minG: 1, maxG: 1 });
  });

  it.each([undefined, "", "Saison"])("gives a total and no range for the style name %s", (style) => {
    expect(dryHopSummary([hop("h1", "dryHop", 60)], 20, style)).toEqual({ totalG: 60, range: null });
  });
});
