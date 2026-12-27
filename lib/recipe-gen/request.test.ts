import { describe, expect, it } from "vitest";
import { isCloneRequest, parseGenerateRequest, STYLE_ORIGIN_WORDS } from "./request";

const RECIPE_ID = "0b6f9a52-3c1e-4d7a-9e2b-5f8c1d4a7e60";
const valid = { prompt: "a dry stout", dryHopGPerL: 1 };
const paths = (input: unknown) => {
  const parsed = parseGenerateRequest(input);
  return parsed.ok ? [] : parsed.problems.map((problem) => problem.path);
};

describe("parseGenerateRequest", () => {
  it.each([
    ["dryHop", ["in", "out"]],
    ["strength", ["lighter", "stronger"]],
    ["bitterness", ["softer", "firmer"]],
    ["body", ["lighter", "fuller"]],
  ])("accepts every allowed %s selection", (id, values) => {
    for (const value of values) {
      expect(parseGenerateRequest({ ...valid, selections: { [id]: value } })).toEqual({
        ok: true,
        request: { ...valid, selections: { [id]: value }, references: {} },
      });
    }
  });

  it("accepts all selections together, and a body without the key", () => {
    const selections = { dryHop: "out", strength: "stronger", bitterness: "firmer", body: "fuller" };
    expect(parseGenerateRequest({ ...valid, selections })).toMatchObject({ ok: true, request: { selections } });
    const without = parseGenerateRequest(valid);
    expect(without.ok && without.request).not.toHaveProperty("selections");
  });

  it.each([
    ["an unknown selection", { colour: "dark" }, "selections.colour"],
    ["an inherited key name", { toString: "in" }, "selections.toString"],
    ["Typical", { strength: "typical" }, "selections.strength"],
    ["another selection's value", { dryHop: "lighter" }, "selections.dryHop"],
    ["a boolean", { dryHop: true }, "selections.dryHop"],
    ["a null value", { body: null }, "selections.body"],
    ["a list", ["out"], "selections"],
    ["null", null, "selections"],
  ])("rejects %s in selections with its path", (_case, selections, path) => {
    expect(paths({ ...valid, selections })).toEqual([path]);
  });

  it("accepts a prompt and rate, trims the prompt and defaults references to an empty object", () => {
    expect(parseGenerateRequest({ ...valid, prompt: "  a dry stout \n" })).toEqual({
      ok: true,
      request: { prompt: "a dry stout", dryHopGPerL: 1, references: {} },
    });
  });

  it("accepts every reference kind at its limits", () => {
    const references = {
      text: "x".repeat(4000),
      recipeIds: Array(5).fill(RECIPE_ID),
      ingredients: [{ id: "c".repeat(100), maxG: 100_000 }, ...Array(19).fill({ id: "citra" })],
    };
    expect(parseGenerateRequest({ ...valid, prompt: "p".repeat(1000), dryHopGPerL: 20, references })).toEqual({
      ok: true,
      request: { prompt: "p".repeat(1000), dryHopGPerL: 20, references },
    });
    expect(parseGenerateRequest({ ...valid, dryHopGPerL: 0.5 }).ok).toBe(true);
  });

  it.each([
    ["a 1,001-character prompt", { ...valid, prompt: "p".repeat(1001) }, "prompt"],
    ["a whitespace-only prompt", { ...valid, prompt: " \n\t " }, "prompt"],
    ["a missing prompt", { dryHopGPerL: 1 }, "prompt"],
    ["a numeric prompt", { ...valid, prompt: 5 }, "prompt"],
    ["dryHopGPerL of 0.4", { ...valid, dryHopGPerL: 0.4 }, "dryHopGPerL"],
    ["dryHopGPerL of 21", { ...valid, dryHopGPerL: 21 }, "dryHopGPerL"],
    ["a missing dryHopGPerL", { prompt: "a dry stout" }, "dryHopGPerL"],
    ["a string dryHopGPerL", { ...valid, dryHopGPerL: "1" }, "dryHopGPerL"],
    ["an unknown top-level key", { ...valid, model: "x" }, "model"],
    ["references that are a list", { ...valid, references: [] }, "references"],
    ["an unknown references key", { ...valid, references: { urls: [] } }, "references.urls"],
    ["a 4,001-character references.text", { ...valid, references: { text: "x".repeat(4001) } }, "references.text"],
    ["a non-UUID recipe id", { ...valid, references: { recipeIds: ["not-a-uuid"] } }, "references.recipeIds[0]"],
    ["six recipe ids", { ...valid, references: { recipeIds: Array(6).fill(RECIPE_ID) } }, "references.recipeIds"],
    ["21 ingredients", { ...valid, references: { ingredients: Array(21).fill({ id: "citra" }) } }, "references.ingredients"],
    ["an empty ingredient id", { ...valid, references: { ingredients: [{ id: "" }] } }, "references.ingredients[0].id"],
    ["a 101-character ingredient id", { ...valid, references: { ingredients: [{ id: "c".repeat(101) }] } }, "references.ingredients[0].id"],
    ["a zero maxG", { ...valid, references: { ingredients: [{ id: "citra", maxG: 0 }] } }, "references.ingredients[0].maxG"],
    ["a maxG above 100,000", { ...valid, references: { ingredients: [{ id: "citra", maxG: 100_001 }] } }, "references.ingredients[0].maxG"],
    ["an unknown ingredient key", { ...valid, references: { ingredients: [{ id: "citra", g: 5 }] } }, "references.ingredients[0].g"],
    ["an ingredient that is not an object", { ...valid, references: { ingredients: ["citra"] } }, "references.ingredients[0]"],
  ])("rejects %s", (_case, input, path) => {
    expect(paths(input)).toContain(path);
  });

  it.each([30, 60, 90])("accepts a boilTimeMin of %s and carries it", (boilTimeMin) => {
    expect(parseGenerateRequest({ ...valid, boilTimeMin })).toEqual({
      ok: true,
      request: { prompt: "a dry stout", dryHopGPerL: 1, boilTimeMin, references: {} },
    });
  });

  it("leaves boilTimeMin out of the request when it is absent", () => {
    const parsed = parseGenerateRequest(valid);
    expect(parsed.ok && "boilTimeMin" in parsed.request).toBe(false);
  });

  it.each([29, 91, 45.5, "60", null])("rejects a boilTimeMin of %j with a problem at boilTimeMin", (boilTimeMin) => {
    expect(parseGenerateRequest({ ...valid, boilTimeMin })).toEqual({
      ok: false,
      problems: [{ path: "boilTimeMin", message: "Must be whole minutes from 30 to 90." }],
    });
  });

  it("rejects references over 16,000 UTF-8 bytes", () => {
    const references = { text: "€".repeat(4000), ingredients: Array(20).fill({ id: "€".repeat(100), maxG: 1 }) };
    expect(paths({ ...valid, references })).toEqual(["references"]);
  });

  it.each([null, "a dry stout", 5, []])("rejects a body of %j without throwing", (input) => {
    expect(paths(input)).toEqual([""]);
  });
});

describe("isCloneRequest", () => {
  it.each([
    ["a Guinness clone", true],
    ["a CLONE of my favourite", true],
    ["a copycat stout", true],
    ["something that tastes like coffee", true],
    ["make it taste like toast", true],
    ["a stout like Guinness", true],
    ["Like Guinness but drier", true],
    ["a beer I like", false],
    ["a beer people like a lot", false],
    ["cloned yeast", false],
    ["a dry stout", false],
    ["tastes like Punk IPA", true],
    ["Irish dry stout", false],
    ["like Belgian witbier", false],
    ["like German pils", false],
    ["something like Belgian witbier", false],
    ["Like English bitter but stronger", false],
    ["like IRISH red ale", false],
    ["a lager like Bavarian helles", false],
    ["like Belgian witbier, or like Guinness", true],
    ["a Belgian witbier clone", true],
    ["tastes like Belgian witbier", true],
    ["a stout like Irish Guinness", false],
  ])("%s → %s", (prompt, expected) => {
    expect(isCloneRequest(prompt)).toBe(expected);
  });

  it("lists style and origin words and no brand names", () => {
    expect(STYLE_ORIGIN_WORDS).toEqual(
      expect.arrayContaining(["Belgian", "English", "American", "German", "Czech", "Irish", "Scottish", "British", "Japanese", "Bavarian"]),
    );
    for (const brand of ["Guinness", "Punk", "IPA"]) expect(STYLE_ORIGIN_WORDS).not.toContain(brand);
  });
});
