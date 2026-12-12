import { catalog } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import type { OwnLibrary } from "../library/repository";
import { closeMatches, resolveIngredient } from "./resolve";

const none: OwnLibrary = { ingredients: [], styles: [] };
const idsOf = (type: string) => catalog.filter((item) => item.type === type).map((item) => item.id);

describe("resolveIngredient", () => {
  it("finds a catalogue id of the right type only", () => {
    expect(resolveIngredient("fermentable", "roasted-barley", none)?.id).toBe("roasted-barley");
    expect(resolveIngredient("fermentable", "roast-barley", none)).toBeNull();
    expect(resolveIngredient("yeast", "citra", none)).toBeNull();
  });

  it("finds the owner's ingredient of the matching kind before the catalogue", () => {
    const own: OwnLibrary = {
      ingredients: [{ id: "citra", version: 1, name: "My Citra", kind: "hop", body: { alphaAcidPercent: 13 } }],
      styles: [],
    };
    expect(resolveIngredient("hop", "citra", own)).toEqual(own.ingredients[0]);
    expect(resolveIngredient("yeast", "citra", own)).toBeNull();
  });
});

describe("closeMatches", () => {
  it("ranks roasted-barley first for roast-barley, with at most 3 fermentable ids", () => {
    const matches = closeMatches("fermentable", "roast-barley");
    expect(matches[0]).toBe("roasted-barley");
    expect(matches.length).toBeLessThanOrEqual(3);
    expect(matches.every((id) => idsOf("fermentable").includes(id))).toBe(true);
  });

  it("offers only yeast ids for a hop id used as the yeast", () => {
    const matches = closeMatches("yeast", "citra");
    expect(matches).toHaveLength(3);
    expect(matches.every((id) => idsOf("yeast").includes(id))).toBe(true);
  });

  it("reads the unknown id in lower case with hyphens as spaces", () => {
    expect(closeMatches("hop", "EAST-KENT-GOLDINGS")[0]).toBe("east-kent-goldings");
  });
});
