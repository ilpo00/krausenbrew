import type { Equipment, FermentableUse, HopForm, HopUse, Recipe } from "../../src/index";

interface GfRecipe {
  id: number;
  batch_size: number;
  boil_time: number;
  efficiency: number;
  losses: number;
  og: number;
  fg: number;
  srm: number;
  ibu: number;
  abv: number;
  equipment_profile: {
    boil_loss: number;
    mash_thickness: number;
    mash_tun_deadspace: number;
    mash_grain_absorption: number;
  } | null;
  fermentables: {
    amount: number;
    ppg: number;
    lovibond: number;
    fermentable_usage_type_id: number;
    name: string;
  }[];
  hops: {
    amount: number;
    aa: number;
    time: number;
    temperature: number | null;
    hop_usage_type_id: number;
    hop_type_id: number;
    ibu: number;
  }[];
  yeasts: { attenuation: number }[];
  mash_steps: { temperature: number }[];
}

export type { GfRecipe };

const FERMENTABLE_USE: Record<number, FermentableUse> = {
  10: "mash",
  20: "extract",
  30: "steep",
  40: "late",
};

const HOP_FORM: Record<number, HopForm> = { 10: "leaf", 20: "pellet", 30: "plug" };

const HOP_USE: Record<number, HopUse> = {
  10: "mash",
  15: "firstWort",
  20: "boil",
  30: "hopStand",
  40: "dryHop",
};

export function toRecipe(r: GfRecipe): Recipe {
  return {
    batchSizeL: r.batch_size,
    boilTimeMin: r.boil_time,
    efficiency: r.efficiency,
    fermentables: r.fermentables.map((f) => ({
      massKg: f.amount,
      potentialPpg: f.ppg,
      colourLovibond: f.lovibond,
      use: FERMENTABLE_USE[f.fermentable_usage_type_id],
      fermentable: !/^(lactose|maltodextrin)$/i.test(f.name),
    })),
    hops: r.hops.map((h) => ({
      form: HOP_FORM[h.hop_type_id],
      massG: h.amount,
      alphaAcidPercent: h.aa,
      use: HOP_USE[h.hop_usage_type_id],
      timeMin: h.time,
      temperatureC: h.temperature,
    })),
    yeasts: r.yeasts.map((y) => ({ attenuation: y.attenuation })),
    mashSteps: r.mash_steps.map((m) => ({ temperatureC: m.temperature })),
  };
}

export function toEquipment(r: GfRecipe): Equipment {
  const e = r.equipment_profile;
  return {
    lossesL: r.losses,
    boilOffLPerHour: e?.boil_loss ?? 0,
    mashRatioLPerKg: e?.mash_thickness ?? 2.7,
    mashDeadSpaceL: e?.mash_tun_deadspace ?? 0,
    grainAbsorptionLPerKg: e?.mash_grain_absorption ?? 0,
  };
}
