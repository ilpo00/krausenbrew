import type { EquipmentBody } from "./body";

export const PRESET_KEY = "brew-monk-30l";
export const PRESET_NAME = "Brew Monk 30 L";

export const PRESET: EquipmentBody = {
  batchSizeL: 23,
  lossesL: 0.2,
  boilOffLPerHour: 3.6,
  mashDeadSpaceL: 7,
  mashRatioLPerKg: 2.7,
  grainAbsorptionLPerKg: 1.043,
  efficiency: 0.794,
  maxPreBoilL: 30,
};
