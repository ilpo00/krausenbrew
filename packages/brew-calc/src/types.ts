export type FermentableUse = "mash" | "extract" | "steep" | "late";

export interface Fermentable {
  massKg: number;
  potentialPpg: number;
  colourLovibond: number;
  use: FermentableUse;
  fermentable: boolean;
}

export type HopUse = "mash" | "firstWort" | "boil" | "hopStand" | "dryHop";

export type HopForm = "leaf" | "pellet" | "plug";

export interface Hop {
  form: HopForm;
  massG: number;
  alphaAcidPercent: number;
  use: HopUse;
  timeMin: number;
  temperatureC: number | null;
}

export interface Yeast {
  attenuation: number;
}

export interface MashStep {
  temperatureC: number;
}

export interface Recipe {
  batchSizeL: number;
  boilTimeMin: number;
  efficiency: number;
  fermentables: Fermentable[];
  hops: Hop[];
  yeasts: Yeast[];
  mashSteps: MashStep[];
}

export interface Equipment {
  lossesL: number;
  boilOffLPerHour: number;
  mashRatioLPerKg: number;
  mashDeadSpaceL: number;
  grainAbsorptionLPerKg: number;
}

export interface VolumeResult {
  postBoilL: number;
  preBoilL: number;
  mashL: number;
  spargeL: number;
}

export interface RecipeResult {
  og: number;
  preBoilGravity: number;
  fg: number;
  attenuation: number;
  abv: number;
  ibu: number;
  hopIbu: number[];
  srm: number;
  ebc: number;
  volumes: VolumeResult;
}
