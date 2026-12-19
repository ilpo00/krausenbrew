export type WaterIon = "calciumPpm" | "magnesiumPpm" | "sodiumPpm" | "chloridePpm" | "sulfatePpm" | "bicarbonatePpm";

export const WATER_IONS: readonly WaterIon[] = [
  "calciumPpm",
  "magnesiumPpm",
  "sodiumPpm",
  "chloridePpm",
  "sulfatePpm",
  "bicarbonatePpm",
];

export type WaterPreset = { id: string; name: string; group: string } & Record<WaterIon, number | null>;

export const WATER_PRESETS: readonly WaterPreset[] = [
  { id: "preset:pilsner", name: "Pilsner (soft)", group: "Lager", calciumPpm: 28, magnesiumPpm: 5, sodiumPpm: null, chloridePpm: 25, sulfatePpm: 25, bicarbonatePpm: 25 },
  { id: "preset:helles", name: "Helles / light lager", group: "Lager", calciumPpm: 55, magnesiumPpm: 8, sodiumPpm: null, chloridePpm: 40, sulfatePpm: 30, bicarbonatePpm: 60 },
  { id: "preset:pale-ale", name: "Pale ale", group: "Ale", calciumPpm: 100, magnesiumPpm: 10, sodiumPpm: 15, chloridePpm: 60, sulfatePpm: 200, bicarbonatePpm: 75 },
  { id: "preset:ipa", name: "IPA (sulphate)", group: "Ale", calciumPpm: 125, magnesiumPpm: 15, sodiumPpm: 15, chloridePpm: 50, sulfatePpm: 275, bicarbonatePpm: 50 },
  { id: "preset:hazy-ipa", name: "Hazy IPA (chloride)", group: "Ale", calciumPpm: 125, magnesiumPpm: 12, sodiumPpm: 15, chloridePpm: 175, sulfatePpm: 75, bicarbonatePpm: 40 },
  { id: "preset:amber", name: "Amber / malty", group: "Ale", calciumPpm: 80, magnesiumPpm: 12, sodiumPpm: null, chloridePpm: 80, sulfatePpm: 90, bicarbonatePpm: 120 },
  { id: "preset:stout", name: "Stout / porter", group: "Dark", calciumPpm: 80, magnesiumPpm: 10, sodiumPpm: 30, chloridePpm: 80, sulfatePpm: 50, bicarbonatePpm: 200 },
  { id: "preset:wheat", name: "Wheat", group: "Ale", calciumPpm: 60, magnesiumPpm: null, sodiumPpm: null, chloridePpm: 60, sulfatePpm: 40, bicarbonatePpm: 60 },
  { id: "preset:burton", name: "Burton bitter", group: "Ale", calciumPpm: 300, magnesiumPpm: 40, sodiumPpm: 30, chloridePpm: 40, sulfatePpm: 600, bicarbonatePpm: 150 },
];

export function waterPresetById(id: string | null): WaterPreset | null {
  return id === null ? null : (WATER_PRESETS.find((preset) => preset.id === id) ?? null);
}
