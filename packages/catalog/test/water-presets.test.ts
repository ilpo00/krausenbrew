import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WATER_IONS, WATER_PRESETS, waterPresetById } from "../src/index";

const RANGES: Record<string, Record<string, [number, number] | null>> = {
  "preset:pilsner": { calciumPpm: [5, 50], magnesiumPpm: [0, 10], sodiumPpm: null, chloridePpm: [0, 50], sulfatePpm: [0, 50], bicarbonatePpm: [0, 50] },
  "preset:ipa": { calciumPpm: [100, 150], magnesiumPpm: [10, 20], sodiumPpm: [0, 30], chloridePpm: [25, 75], sulfatePpm: [200, 350], bicarbonatePpm: [25, 75] },
  "preset:stout": { calciumPpm: [50, 110], magnesiumPpm: [5, 15], sodiumPpm: [0, 60], chloridePpm: [50, 110], sulfatePpm: [0, 100], bicarbonatePpm: [150, 250] },
  "preset:amber": { calciumPpm: [50, 110], magnesiumPpm: [5, 20], sodiumPpm: null, chloridePpm: [60, 100], sulfatePpm: [50, 130], bicarbonatePpm: [80, 160] },
  "preset:burton": { calciumPpm: [250, 350], magnesiumPpm: [30, 50], sodiumPpm: [20, 40], chloridePpm: [20, 60], sulfatePpm: [450, 750], bicarbonatePpm: [100, 200] },
};

describe("water presets shape", () => {
  it("has the nine styles with unique prefixed ids, names, groups and valid ions", () => {
    expect(WATER_PRESETS).toHaveLength(9);
    expect(new Set(WATER_PRESETS.map((p) => p.id)).size).toBe(9);
    for (const preset of WATER_PRESETS) {
      expect(preset.id.startsWith("preset:")).toBe(true);
      expect(preset.name.trim()).not.toBe("");
      expect(preset.group.trim()).not.toBe("");
      for (const ion of WATER_IONS) {
        const value = preset[ion];
        if (value !== null) {
          expect(Number.isFinite(value)).toBe(true);
          expect(value).toBeGreaterThanOrEqual(0);
          expect(value).toBeLessThanOrEqual(1000);
        }
      }
      expect(WATER_IONS.some((ion) => preset[ion] !== null)).toBe(true);
    }
    expect(waterPresetById("preset:ipa")?.name).toMatch(/IPA/);
    expect(waterPresetById("nope")).toBeNull();
  });

  it("has at least one preset with an unset ion", () => {
    expect(WATER_PRESETS.some((p) => WATER_IONS.some((ion) => p[ion] === null))).toBe(true);
  });
});

describe("water presets ranges", () => {
  it.each(Object.keys(RANGES))("keeps %s inside its stated ranges", (id) => {
    const preset = waterPresetById(id)!;
    for (const ion of WATER_IONS) {
      const range = RANGES[id][ion];
      if (range === null) expect(preset[ion]).toBeNull();
      else {
        expect(preset[ion]).toBeGreaterThanOrEqual(range[0]);
        expect(preset[ion]).toBeLessThanOrEqual(range[1]);
      }
    }
  });

  it("does not import licensed data", () => {
    const source = readFileSync(join(import.meta.dirname, "../src/water-presets.ts"), "utf8");
    expect(source).not.toMatch(/data\//);
  });
});
