import { calculateRecipe } from "@krausenbrew/brew-calc";
import { describe, expect, it } from "vitest";
import { PRESET } from "../equipment/preset";
import type { OwnLibrary } from "../library/repository";
import { toEngineInputs, validateRecipeBody, type RecipeBody } from "../recipe/body";
import { assembleRecipe } from "./assemble";
import {
  DRY_HOP_ONLY,
  FIXTURES,
  HOP_AS_YEAST,
  MISSPELT_MALT,
  PALE_ALE,
  PALE_STOUT,
  SINGLE_MALT,
  STOUT,
} from "./fixtures";
import { validateIntent, type RecipeIntent } from "./intent";
import { FakeModel } from "./model";

const fermentableKg = (body: RecipeBody) => body.fermentables.map((line) => line.massKg);
const hopG = (body: RecipeBody) => body.hops.map((line) => line.massG);
const kinds = (findings: { kind: string }[]) => findings.map((finding) => finding.kind);

const own: OwnLibrary = {
  ingredients: [
    { id: "4f1c0d2e-house-malt", name: "House malt", kind: "fermentable", body: { potentialPpg: 37, colourLovibond: 3, fermentable: true } },
  ],
  styles: [
    {
      id: "9b7a-house-stout",
      name: "House stout",
      body: { ogMin: 1.04, ogMax: 1.05, fgMin: 1.007, fgMax: 1.011, ibuMin: 25, ibuMax: 45, srmMin: 25, srmMax: 40, abvMin: 4, abvMax: 4.5 },
    },
  ],
};

describe("assembleRecipe", () => {
  it("assembles the stout from FakeModel within OG 0.003, IBU 3 and EBC 4 of its targets", async () => {
    const validation = validateIntent(await new FakeModel(FIXTURES).generate({ prompt: "a dry stout" }));
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const { body, numbers, findings } = assembleRecipe(validation.intent, PRESET);
    expect(numbers).not.toBeNull();
    expect(Math.abs(numbers!.og - 1.045)).toBeLessThanOrEqual(0.003);
    expect(Math.abs(numbers!.ibu - 38)).toBeLessThanOrEqual(3);
    expect(Math.abs(numbers!.ebc - 70)).toBeLessThanOrEqual(4);
    expect(findings).toEqual([]);
    expect(body.batchSizeL).toBe(23);
    expect(body.boilTimeMin).toBe(60);
    expect(body.fermentables.map((line) => [line.id, line.ref])).toEqual([
      ["f-1", { kind: "catalog", id: "pale-ale-malt" }],
      ["f-2", { kind: "catalog", id: "flaked-barley" }],
      ["f-3", { kind: "catalog", id: "roasted-barley" }],
    ]);
    expect(body.hops.map((line) => [line.id, line.use, line.timeMin])).toEqual([["h-1", "boil", 60]]);
    expect(body.yeasts.map((line) => [line.id, line.ref])).toEqual([["y-1", { kind: "catalog", id: "english-ale-dry" }]]);
    expect(body.mashSteps).toEqual([{ id: "mash-step-1", temperatureC: 66, timeMin: 60 }]);
    expect(body.fermentationSteps).toEqual([{ id: "ferm-1", name: "Primary", temperatureC: 19, days: 14 }]);
  });

  it.each(Object.entries(FIXTURES))("returns a body that passes validateRecipeBody for %s", (_prompt, intent) => {
    expect(validateIntent(intent).ok).toBe(true);
    expect(validateRecipeBody(assembleRecipe(intent, PRESET).body)).toBe(true);
  });

  it("keeps the grist shares and the bitterness shares when there is no EBC target", () => {
    const { body, numbers } = assembleRecipe(PALE_ALE, PRESET);
    const total = fermentableKg(body).reduce((sum, kg) => sum + kg, 0);
    body.fermentables.forEach((line, index) => {
      expect(Math.abs(line.massKg / total - PALE_ALE.fermentables[index].sharePercent / 100)).toBeLessThanOrEqual(1e-9);
    });
    const { recipe, equipment } = toEngineInputs(body, PRESET);
    const { hopIbu, ibu } = calculateRecipe(recipe, equipment);
    expect(ibu).toBeCloseTo(numbers!.ibu, 9);
    PALE_ALE.hops.forEach((hop, index) => {
      expect(Math.abs(hopIbu[index] - (hop.bitternessPercent / 100) * ibu)).toBeLessThanOrEqual(1e-6 * ibu);
    });
    expect(body.hops.map((line) => [line.use, line.timeMin, line.temperatureC])).toEqual([
      ["boil", 60, null],
      ["boil", 15, null],
      ["hopStand", 20, null],
      ["dryHop", 0, null],
    ]);
    expect(body.misc).toEqual([{ id: "misc-1", ...PALE_ALE.misc[0] }]);
  });

  it("takes no amount from the intent: masses depend on shares, targets and equipment only", () => {
    const renamed = { ...STOUT, name: "Another name", rationale: "Different words.", description: "Other prose." };
    const first = assembleRecipe(STOUT, PRESET).body;
    const second = assembleRecipe(renamed, PRESET).body;
    expect(fermentableKg(second)).toEqual(fermentableKg(first));
    expect(hopG(second)).toEqual(hopG(first));

    const lossless = { ...PRESET, lossesL: 0 };
    const single = fermentableKg(assembleRecipe(STOUT, lossless).body);
    const double = fermentableKg(assembleRecipe({ ...STOUT, targets: { ...STOUT.targets, batchSizeL: 46 } }, lossless).body);
    double.forEach((kg, index) => expect(Math.abs(kg / (2 * single[index]) - 1)).toBeLessThanOrEqual(1e-6));

    const twoDry: RecipeIntent = {
      ...PALE_ALE,
      targets: { ...PALE_ALE.targets, batchSizeL: 20 },
      hops: [...PALE_ALE.hops, { id: "mosaic", role: "dryHop", timeMin: 0, bitternessPercent: 0 }],
    };
    const dry = assembleRecipe(twoDry, PRESET).body.hops.filter((line) => line.use === "dryHop");
    expect(dry.map((line) => line.massG)).toEqual([30, 30]);
  });

  it("leaves out an unknown fermentable, names close matches and still computes the rest", () => {
    const { body, numbers, findings } = assembleRecipe(MISSPELT_MALT, PRESET);
    const unresolved = findings.filter((finding) => finding.kind === "unresolved");
    expect(unresolved).toHaveLength(1);
    expect(unresolved[0]).toMatchObject({ line: "fermentable", id: "roast-barley" });
    const matches = unresolved[0].kind === "unresolved" ? unresolved[0].matches : [];
    expect(matches[0]).toBe("roasted-barley");
    expect(matches.length).toBeLessThanOrEqual(3);
    expect(body.fermentables.map((line) => line.ref?.id)).toEqual(["pale-ale-malt", "flaked-barley"]);
    expect(numbers).not.toBeNull();
    expect(Math.abs(numbers!.og - MISSPELT_MALT.targets.og)).toBeLessThanOrEqual(0.003);
  });

  it("treats a hop id used as the yeast as unresolved, with yeast ids as matches", () => {
    const { findings } = assembleRecipe(HOP_AS_YEAST, PRESET);
    const yeast = findings.find((finding) => finding.kind === "unresolved" && finding.line === "yeast");
    expect(yeast).toMatchObject({ id: "citra" });
    expect(yeast && yeast.kind === "unresolved" && yeast.matches).toEqual(expect.arrayContaining(["english-ale-dry"]));
  });

  it("resolves the owner's custom ingredient and style, and flags the wrong kind and an absent style", () => {
    const custom: RecipeIntent = {
      ...STOUT,
      style: { kind: "own", id: "9b7a-house-stout" },
      fermentables: [{ id: "4f1c0d2e-house-malt", sharePercent: 90, use: "mash" }, STOUT.fermentables[2]],
    };
    const resolved = assembleRecipe(custom, PRESET, own);
    expect(resolved.body.fermentables[0].ref).toEqual({ kind: "custom", id: "4f1c0d2e-house-malt" });
    expect(resolved.body.styleId).toBe("9b7a-house-stout");
    expect(kinds(resolved.findings)).toEqual([]);

    const wrongKind: RecipeIntent = { ...custom, hops: [{ ...STOUT.hops[0], id: "4f1c0d2e-house-malt" }] };
    expect(assembleRecipe(wrongKind, PRESET, own).findings).toContainEqual(
      expect.objectContaining({ kind: "unresolved", line: "hop", id: "4f1c0d2e-house-malt" }),
    );

    const absent = assembleRecipe({ ...custom, style: { kind: "own", id: "no-such-style" } }, PRESET, own);
    expect(absent.body.styleId).toBeNull();
    expect(absent.findings).toContainEqual({ kind: "unresolved-style", id: "no-such-style" });
    expect(assembleRecipe(custom, PRESET).findings).toContainEqual({ kind: "unresolved-style", id: "9b7a-house-stout" });
  });

  it("reports solver nulls for colour on one fermentable and for IBU with only a dry hop", () => {
    const single = assembleRecipe(SINGLE_MALT, PRESET);
    expect(single.findings).toContainEqual({ kind: "solver-null", solver: "colour" });
    expect(validateRecipeBody(single.body)).toBe(true);
    expect(Math.abs(single.numbers!.og - SINGLE_MALT.targets.og)).toBeLessThanOrEqual(0.003);

    const dry = assembleRecipe(DRY_HOP_ONLY, PRESET);
    expect(dry.findings).toContainEqual({ kind: "solver-null", solver: "ibu" });
    expect(dry.findings).toContainEqual(expect.objectContaining({ kind: "target-miss", target: "ibu", aimed: 30 }));
  });

  it("returns no numbers and a not-computed finding when the yeast is unresolved", () => {
    const { numbers, findings } = assembleRecipe(HOP_AS_YEAST, PRESET);
    expect(numbers).toBeNull();
    expect(kinds(findings)).toContain("not-computed");
    expect(kinds(findings)).not.toContain("target-miss");
  });

  it("reports an unreachable EBC target with aimed and computed values and still returns the body", () => {
    const { body, numbers, findings } = assembleRecipe(PALE_STOUT, PRESET);
    expect(findings).toContainEqual({ kind: "solver-null", solver: "colour" });
    expect(findings).toContainEqual({ kind: "target-miss", target: "ebc", aimed: 3, computed: numbers!.ebc });
    expect(numbers!.ebc - 3).toBeGreaterThan(4);
    expect(body.fermentables).toHaveLength(3);
    expect(validateRecipeBody(body)).toBe(true);
  });
});
