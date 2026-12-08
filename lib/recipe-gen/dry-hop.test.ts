import { describe, expect, it } from "vitest";
import { DRY_HOP_GUIDANCE, DRY_HOP_GUIDANCE_LABEL, defaultDryHopGPerL } from "./dry-hop";

describe("dry-hop guidance", () => {
  it.each([
    ["light-lager", 1],
    ["pale-ipa", 4],
    ["dark-stout", 1],
    ["hazy-ipa", 12],
  ])("gives %s a default of %s g/L", (familyId, grams) => {
    expect(defaultDryHopGPerL(familyId)).toBe(grams);
  });

  it("returns null for an unknown family", () => {
    expect(defaultDryHopGPerL("barleywine")).toBeNull();
  });

  it("keeps every range inside 0.5 to 20 g/L with the default inside it", () => {
    expect(DRY_HOP_GUIDANCE).toHaveLength(4);
    for (const family of DRY_HOP_GUIDANCE) {
      expect(family.minGPerL).toBeGreaterThanOrEqual(0.5);
      expect(family.defaultGPerL).toBeGreaterThanOrEqual(family.minGPerL);
      expect(family.maxGPerL).toBeGreaterThanOrEqual(family.defaultGPerL);
      expect(family.maxGPerL).toBeLessThanOrEqual(20);
    }
  });

  it("labels the table as general guidance", () => {
    expect(DRY_HOP_GUIDANCE_LABEL).toBe("General guidance, not an engine result");
  });
});
