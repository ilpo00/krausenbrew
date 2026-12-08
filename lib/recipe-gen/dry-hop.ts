export const DRY_HOP_GUIDANCE_LABEL = "General guidance, not an engine result";

export type DryHopGuidance = { id: string; label: string; minGPerL: number; maxGPerL: number; defaultGPerL: number };

export const DRY_HOP_GUIDANCE: readonly DryHopGuidance[] = [
  { id: "light-lager", label: "Light lager", minGPerL: 0.5, maxGPerL: 2, defaultGPerL: 1 },
  { id: "pale-ipa", label: "Pale ale and IPA", minGPerL: 2, maxGPerL: 8, defaultGPerL: 4 },
  { id: "dark-stout", label: "Dark beer and stout", minGPerL: 0.5, maxGPerL: 2, defaultGPerL: 1 },
  { id: "hazy-ipa", label: "Hazy IPA", minGPerL: 8, maxGPerL: 20, defaultGPerL: 12 },
];

export function defaultDryHopGPerL(familyId: string): number | null {
  return DRY_HOP_GUIDANCE.find((family) => family.id === familyId)?.defaultGPerL ?? null;
}
