import { describe, expect, it } from "vitest";
import type { OwnIngredient, OwnStyle } from "./repository";
import { searchOwn } from "./search";

const ingredients: OwnIngredient[] = [
  { id: "1", version: 1, name: "House Pilsner", kind: "fermentable", body: { potentialPpg: 37, colourLovibond: 2, fermentable: true } },
  { id: "2", version: 1, name: "Backyard hop", kind: "hop", body: { alphaAcidPercent: 6 } },
];
const styles: OwnStyle[] = [
  { id: "3", version: 1, name: "House pale", body: { ogMin: 1.04, ogMax: 1.05, fgMin: 1.008, fgMax: 1.012, ibuMin: 10, ibuMax: 30, srmMin: 3, srmMax: 6, abvMin: 4, abvMax: 5 } },
];

describe("searchOwn", () => {
  it("returns everything for an empty query", () => {
    expect(searchOwn(ingredients, " ")).toEqual(ingredients);
  });

  it("matches name and kind, case-insensitively", () => {
    expect(searchOwn(ingredients, "PILS").map((i) => i.id)).toEqual(["1"]);
    expect(searchOwn(ingredients, "hop").map((i) => i.id)).toEqual(["2"]);
    expect(searchOwn(styles, "style").map((s) => s.id)).toEqual(["3"]);
    expect(searchOwn(ingredients, "zzz")).toEqual([]);
  });
});
