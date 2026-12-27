import { calculateRecipe } from "@krausenbrew/brew-calc";
import { describe, expect, it } from "vitest";
import { PRESET } from "../equipment/preset";
import type { OwnLibrary } from "../library/repository";
import { toEngineInputs, validateRecipeBody, type RecipeBody } from "../recipe/body";
import { assembleRecipe, isDryStyle } from "./assemble";
import {
  DRY_HOP_ONLY,
  DRY_MASH_LAGER,
  FIXTURES,
  HOP_AS_YEAST,
  LIGHT_LAGER,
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
const options = { dryHopGPerL: 3 };
const kinds = (findings: { kind: string }[]) => findings.map((finding) => finding.kind);

const own: OwnLibrary = {
  ingredients: [
    { id: "4f1c0d2e-house-malt", version: 1, name: "House malt", kind: "fermentable", body: { potentialPpg: 37, colourLovibond: 3, fermentable: true } },
  ],
  styles: [
    {
      id: "9b7a-house-stout",
      version: 1,
      name: "House stout",
      body: { ogMin: 1.04, ogMax: 1.05, fgMin: 1.007, fgMax: 1.011, ibuMin: 25, ibuMax: 45, srmMin: 25, srmMax: 40, abvMin: 4, abvMax: 4.5 },
    },
  ],
};

describe("assembleRecipe", () => {
  it("drops every dry-hop line without a finding when dry hop is out, and keeps the known one otherwise", () => {
    const intent: RecipeIntent = {
      ...PALE_ALE,
      hops: [...PALE_ALE.hops, { id: "no-such-hop", role: "dryHop", timeMin: 0, bitternessPercent: 0 }],
    };
    const before = structuredClone(intent);
    const out = assembleRecipe(intent, PRESET, { ...options, dryHop: "out" });
    expect(out.body.hops.map((line) => line.use)).toEqual(["boil", "boil", "hopStand"]);
    expect(out.findings).toEqual([]);
    expect(Math.abs(out.numbers!.ibu - PALE_ALE.targets.ibu)).toBeLessThanOrEqual(3);
    expect(intent).toEqual(before);
    for (const choice of [{}, { dryHop: "in" as const }]) {
      const kept = assembleRecipe(intent, PRESET, { ...options, ...choice });
      expect(kept.body.hops.filter((line) => line.use === "dryHop").map((line) => line.ref)).toEqual([{ kind: "catalog", id: "citra" }]);
      expect(kept.findings).toContainEqual(expect.objectContaining({ kind: "unresolved", id: "no-such-hop" }));
    }
  });

  it("assembles the stout from FakeModel within OG 0.003, IBU 3 and EBC 4 of its targets", async () => {
    const validation = validateIntent(await new FakeModel(FIXTURES).generate({ prompt: "a dry stout" }));
    expect(validation.ok).toBe(true);
    if (!validation.ok) return;
    const { body, numbers, findings } = assembleRecipe(validation.intent, PRESET, options);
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
    expect(validateRecipeBody(assembleRecipe(intent, PRESET, options).body)).toBe(true);
  });

  it("keeps the grist shares and the bitterness shares when there is no EBC target", () => {
    const { body, numbers } = assembleRecipe(PALE_ALE, PRESET, { dryHopGPerL: 5 });
    const total = fermentableKg(body).reduce((sum, kg) => sum + kg, 0);
    body.fermentables.forEach((line, index) => {
      expect(Math.abs(line.massKg / total - PALE_ALE.fermentables[index].sharePercent / 100)).toBeLessThanOrEqual(2e-3);
    });
    const { recipe, equipment } = toEngineInputs(body, PRESET);
    const { hopIbu, ibu } = calculateRecipe(recipe, equipment);
    expect(ibu).toBeCloseTo(numbers!.ibu, 9);
    PALE_ALE.hops.forEach((hop, index) => {
      expect(Math.abs(hopIbu[index] - (hop.bitternessPercent / 100) * ibu)).toBeLessThanOrEqual(2e-3 * ibu);
    });
    expect(body.hops.map((line) => [line.use, line.timeMin, line.temperatureC])).toEqual([
      ["boil", 60, null],
      ["boil", 15, null],
      ["hopStand", 20, 80],
      ["dryHop", 0, null],
    ]);
    expect(body.misc).toEqual([{ id: "misc-1", ...PALE_ALE.misc[0] }]);
  });

  it("rounds fermentables to 2 dp and hops to 1 dp", () => {
    const decimals = (value: number) => (String(value).split(".")[1] ?? "").length;
    const { body } = assembleRecipe(STOUT, PRESET, options);
    expect(body.fermentables.every((line) => decimals(line.massKg) <= 2)).toBe(true);
    expect(body.hops.every((line) => decimals(line.massG) <= 1)).toBe(true);
  });

  it("takes no amount from the intent: masses depend on shares, targets and equipment only", () => {
    const renamed = { ...STOUT, name: "Another name", rationale: "Different words.", description: "Other prose." };
    const first = assembleRecipe(STOUT, PRESET, options).body;
    const second = assembleRecipe(renamed, PRESET, options).body;
    expect(fermentableKg(second)).toEqual(fermentableKg(first));
    expect(hopG(second)).toEqual(hopG(first));

    const lossless = { ...PRESET, lossesL: 0 };
    const single = fermentableKg(assembleRecipe(STOUT, lossless, options).body);
    const double = fermentableKg(assembleRecipe({ ...STOUT, targets: { ...STOUT.targets, batchSizeL: 46 } }, lossless, options).body);
    double.forEach((kg, index) => expect(Math.abs(kg / (2 * single[index]) - 1)).toBeLessThanOrEqual(2e-2));
  });

  it("splits the brewer's dry-hop rate times the batch size equally between the dry-hop lines", () => {
    const twoDry: RecipeIntent = {
      ...PALE_ALE,
      targets: { ...PALE_ALE.targets, batchSizeL: 20 },
      hops: [...PALE_ALE.hops, { id: "mosaic", role: "dryHop", timeMin: 0, bitternessPercent: 0 }],
    };
    const dryG = (dryHopGPerL: number) =>
      assembleRecipe(twoDry, PRESET, { dryHopGPerL })
        .body.hops.filter((line) => line.use === "dryHop")
        .map((line) => line.massG);
    expect(dryG(3)).toEqual([30, 30]);
    expect(dryG(6)).toEqual([60, 60]);
  });

  it.each([0.4, 20.1, NaN])("throws a RangeError for a dry-hop rate of %s g/L", (dryHopGPerL) => {
    expect(() => assembleRecipe(PALE_ALE, PRESET, { dryHopGPerL })).toThrow(RangeError);
  });

  it.each([0.5, 20])("accepts a dry-hop rate of %s g/L", (dryHopGPerL) => {
    const dry = assembleRecipe(PALE_ALE, PRESET, { dryHopGPerL }).body.hops.find((line) => line.use === "dryHop");
    expect(dry?.massG).toBeCloseTo(dryHopGPerL * PALE_ALE.targets.batchSizeL, 9);
  });

  it("writes the light lager's boil time, a first-wort line and a flameout hop stand at 100 °C", () => {
    const { body, numbers } = assembleRecipe(LIGHT_LAGER, PRESET, options);
    expect(body.boilTimeMin).toBe(30);
    expect(body.hops.map((line) => [line.use, line.timeMin, line.temperatureC])).toEqual([
      ["firstWort", 0, null],
      ["hopStand", 10, 100],
    ]);
    expect(Math.abs(numbers!.ibu - LIGHT_LAGER.targets.ibu)).toBeLessThanOrEqual(3);
  });

  it("notes DMS risk for a mostly pilsner grist boiled under 60 min and still returns a valid body", () => {
    const { body, numbers, findings } = assembleRecipe(LIGHT_LAGER, PRESET, options);
    expect(findings).toEqual([{ kind: "dms", pilsPercent: 90, boilTimeMin: 30 }]);
    expect(validateRecipeBody(body)).toBe(true);
    expect(numbers).not.toBeNull();

    expect(kinds(assembleRecipe({ ...LIGHT_LAGER, boilTimeMin: 60 }, PRESET, options).findings)).not.toContain("dms");
    const halfPils: RecipeIntent = {
      ...LIGHT_LAGER,
      fermentables: [
        { id: "pilsner-malt", sharePercent: 50, use: "mash" },
        { id: "vienna-malt", sharePercent: 50, use: "mash" },
      ],
    };
    expect(kinds(assembleRecipe(halfPils, PRESET, options).findings)).not.toContain("dms");
  });

  it("leaves out an unknown fermentable, names close matches and still computes the rest", () => {
    const { body, numbers, findings } = assembleRecipe(MISSPELT_MALT, PRESET, options);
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
    const { findings } = assembleRecipe(HOP_AS_YEAST, PRESET, options);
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
    const resolved = assembleRecipe(custom, PRESET, options, own);
    expect(resolved.body.fermentables[0].ref).toEqual({ kind: "custom", id: "4f1c0d2e-house-malt" });
    expect(resolved.body.styleId).toBe("9b7a-house-stout");
    expect(kinds(resolved.findings)).toEqual([]);

    const wrongKind: RecipeIntent = { ...custom, hops: [{ ...STOUT.hops[0], id: "4f1c0d2e-house-malt" }] };
    expect(assembleRecipe(wrongKind, PRESET, options, own).findings).toContainEqual(
      expect.objectContaining({ kind: "unresolved", line: "hop", id: "4f1c0d2e-house-malt" }),
    );

    const absent = assembleRecipe({ ...custom, style: { kind: "own", id: "no-such-style" } }, PRESET, options, own);
    expect(absent.body.styleId).toBeNull();
    expect(absent.findings).toContainEqual({ kind: "unresolved-style", id: "no-such-style" });
    expect(assembleRecipe(custom, PRESET, options).findings).toContainEqual({ kind: "unresolved-style", id: "9b7a-house-stout" });
  });

  it("reports solver nulls for colour on one fermentable and for IBU with only a dry hop", () => {
    const single = assembleRecipe(SINGLE_MALT, PRESET, options);
    expect(single.findings).toContainEqual({ kind: "solver-null", solver: "colour" });
    expect(validateRecipeBody(single.body)).toBe(true);
    expect(Math.abs(single.numbers!.og - SINGLE_MALT.targets.og)).toBeLessThanOrEqual(0.003);

    const dry = assembleRecipe(DRY_HOP_ONLY, PRESET, options);
    expect(dry.findings).toContainEqual({ kind: "solver-null", solver: "ibu" });
    expect(dry.findings).toContainEqual(expect.objectContaining({ kind: "target-miss", target: "ibu", aimed: 30 }));
  });

  it("returns no numbers and a not-computed finding when the yeast is unresolved", () => {
    const { numbers, findings } = assembleRecipe(HOP_AS_YEAST, PRESET, options);
    expect(numbers).toBeNull();
    expect(kinds(findings)).toContain("not-computed");
    expect(kinds(findings)).not.toContain("target-miss");
  });

  it("reports an unreachable EBC target with aimed and computed values and still returns the body", () => {
    const { body, numbers, findings } = assembleRecipe(PALE_STOUT, PRESET, options);
    expect(findings).toContainEqual({ kind: "solver-null", solver: "colour" });
    expect(findings).toContainEqual({ kind: "target-miss", target: "ebc", aimed: 3, computed: numbers!.ebc });
    expect(numbers!.ebc - 3).toBeGreaterThan(4);
    expect(body.fermentables).toHaveLength(3);
    expect(validateRecipeBody(body)).toBe(true);
  });
});

describe("drier-than-yeast note", () => {
  const drier = (intent: RecipeIntent, library?: OwnLibrary) =>
    assembleRecipe(intent, PRESET, options, library).findings.filter((finding) => finding.kind === "drier-than-yeast");
  const withMash = (mashSteps: RecipeIntent["mashSteps"], style: RecipeIntent["style"] = DRY_MASH_LAGER.style): RecipeIntent => ({
    ...DRY_MASH_LAGER,
    style,
    mashSteps,
  });

  it("is added for a 75 % yeast mashed at 63 / 67 / 76 °C with a non-dry style", () => {
    const [finding] = drier(DRY_MASH_LAGER);
    expect(finding).toMatchObject({ kind: "drier-than-yeast", yeastPercent: 75 });
    expect(finding.kind === "drier-than-yeast" && finding.effectivePercent).toBeGreaterThan(80);
  });

  it("is not added for a single 67 °C step", () => {
    expect(drier(withMash([{ temperatureC: 67, timeMin: 60 }]))).toEqual([]);
  });

  it.each(["Saison", "brut IPA", "Dry Pilsner", "Belgian saison (farmhouse)"])("is not added for the dry style %s", (text) => {
    expect(drier(withMash(DRY_MASH_LAGER.mashSteps, { kind: "text", text }))).toEqual([]);
  });

  it("is added for a style that only contains a dry word inside another word", () => {
    expect(drier(withMash(DRY_MASH_LAGER.mashSteps, { kind: "text", text: "Brutal lager" }))).toHaveLength(1);
  });

  it("is not added for an own style named as a dry style, and is added for another own style", () => {
    const library: OwnLibrary = { ...own, styles: [...own.styles, { ...own.styles[0], id: "s-saison", name: "House Saison" }] };
    expect(drier(withMash(DRY_MASH_LAGER.mashSteps, { kind: "own", id: "s-saison" }), library)).toEqual([]);
    expect(drier(withMash(DRY_MASH_LAGER.mashSteps, { kind: "own", id: "9b7a-house-stout" }), library)).toHaveLength(1);
  });

  it("is not added for a 66 °C lowest step, and leaves the body as it was", () => {
    expect(drier(withMash([{ temperatureC: 66, timeMin: 60 }]))).toEqual([]);
    const low = assembleRecipe(DRY_MASH_LAGER, PRESET, options).body;
    expect(low.mashSteps?.map((step) => step.temperatureC)).toEqual([63, 67, 76]);
    expect(low.yeasts.map((line) => line.ref)).toEqual([{ kind: "catalog", id: "clean-german-lager" }]);
  });

  it("is added for the new fixture only", () => {
    const flagged = Object.entries(FIXTURES).filter(([, intent]) => drier(intent).length > 0);
    expect(flagged.map(([, intent]) => intent)).toEqual([DRY_MASH_LAGER]);
  });

  it("does not match an unresolved or unknown own style as dry", () => {
    expect(isDryStyle({ kind: "own", id: "missing" }, own)).toBe(false);
  });
});

