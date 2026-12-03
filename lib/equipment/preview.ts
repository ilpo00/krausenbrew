import { calculateRecipe, type Recipe, type VolumeResult } from "@krausenbrew/brew-calc";
import { toEngineEquipment, type EquipmentBody } from "./body";
import { SAMPLE_BOIL_TIME_MIN, SAMPLE_GRAIN_KG } from "./sample";

export function sampleRecipe(body: EquipmentBody): Recipe {
  return {
    batchSizeL: body.batchSizeL,
    boilTimeMin: SAMPLE_BOIL_TIME_MIN,
    efficiency: body.efficiency,
    fermentables: [
      { massKg: SAMPLE_GRAIN_KG, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true },
    ],
    hops: [],
    yeasts: [{ attenuation: 0.75 }],
    mashSteps: [{ temperatureC: 66 }],
  };
}

export function previewVolumes(body: EquipmentBody): VolumeResult {
  return calculateRecipe(sampleRecipe(body), toEngineEquipment(body)).volumes;
}
