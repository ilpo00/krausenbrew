import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { EquipmentBody } from "./body";
import { PRESET, PRESET_KEY } from "./preset";

type Profile = Record<string, string | number | null>;

const fixture = JSON.parse(
  readFileSync(new URL("../../docs/phase-2/fixtures/gf-user-recipes.json", import.meta.url), "utf8"),
) as { recipes: { equipment_profile: Profile | null }[] };

const profile = fixture.recipes.map((r) => r.equipment_profile).find((p) => p?.name === "Brew Monk 30L")!;

const MAPPING: Record<Exclude<keyof EquipmentBody, "maxPreBoilL">, string> = {
  lossesL: "trub_and_chiller_loss",
  boilOffLPerHour: "boil_loss",
  mashRatioLPerKg: "mash_thickness",
  mashDeadSpaceL: "mash_tun_deadspace",
  grainAbsorptionLPerKg: "mash_grain_absorption",
  efficiency: "efficiency",
  batchSizeL: "batch_size",
};

describe("Brew Monk 30L preset", () => {
  it("has a key", () => {
    expect(PRESET_KEY).toBe("brew-monk-30l");
  });

  it.each(Object.entries(MAPPING))("%s equals the fixture's %s", (field, source) => {
    expect(PRESET[field as keyof EquipmentBody]).toBe(profile[source]);
  });

  it("has no field the fixture mapping does not cover", () => {
    expect(Object.keys(PRESET).sort()).toEqual([...Object.keys(MAPPING), "maxPreBoilL"].sort());
  });

  it("takes 30 L before the boil, the owner's figure and not from the fixture (#294)", () => {
    expect(PRESET.maxPreBoilL).toBe(30);
  });
});
