import { withFermentationSteps, withMashSteps, withMisc, withWater, SALTS, type RecipeBody } from "./body";
import type { EquipmentBody } from "../equipment/body";
import type { Numbers } from "./calc";

export type Warning = { id: string; text: string; lineId?: string };

export const WARN = {
  boilMinShort: 30,
  boilMinLong: 150,
  hopStandColdC: 60,
  hopStandHotC: 100,
  mashLowC: 60,
  mashHighC: 72,
  mashShortMin: 30,
  primaryColdC: 7,
  primaryHotC: 30,
  primaryShortDays: 4,
  dryHopGPerL: 20,
  saltGPerL: 1,
  roastLovibond: 200,
  roastShare: 0.2,
  overEquipment: 1.2,
  ibu: 120,
  og: 1.1,
} as const;

export function recipeWarnings(source: RecipeBody, equipment: EquipmentBody | null, numbers: Numbers | null): Warning[] {
  const body = withMashSteps(withWater(source));
  const warnings: Warning[] = [];
  const add = (id: string, text: string, lineId?: string) => warnings.push({ id, text, ...(lineId && { lineId }) });

  if (body.boilTimeMin < WARN.boilMinShort) add("boil-short", `A boil of ${body.boilTimeMin} min is very short.`);
  if (body.boilTimeMin > WARN.boilMinLong) add("boil-long", `A boil of ${body.boilTimeMin} min is very long.`);

  for (const hop of body.hops) {
    if (hop.use === "boil" && hop.timeMin > body.boilTimeMin) {
      add(`hop-time-${hop.id}`, `${hop.name} is set to ${hop.timeMin} min, but the boil is only ${body.boilTimeMin} min.`, hop.id);
    }
    if (hop.use !== "hopStand" || hop.temperatureC === null) continue;
    if (hop.temperatureC > WARN.hopStandHotC) {
      add(`hop-hot-${hop.id}`, `${hop.name}: ${hop.temperatureC} °C is above boiling.`, hop.id);
    } else if (hop.temperatureC < WARN.hopStandColdC) {
      add(`hop-cold-${hop.id}`, `${hop.name}: ${hop.temperatureC} °C is cool for a whirlpool and gives little bitterness.`, hop.id);
    }
  }
  for (const line of withMisc(body).misc) {
    if (line.stage === "boil" && line.timeMin !== null && line.timeMin > body.boilTimeMin) {
      add(`misc-time-${line.id}`, `${line.name} is set to ${line.timeMin} min, but the boil is only ${body.boilTimeMin} min.`, line.id);
    }
  }

  const mashed = body.fermentables.filter((line) => line.use === "mash");
  const mashedKg = mashed.reduce((sum, line) => sum + line.massKg, 0);
  if (mashedKg > 0) {
    if (!body.mashSteps.some((step) => step.temperatureC >= WARN.mashLowC && step.temperatureC <= WARN.mashHighC)) {
      add("mash-temperature", `No mash step is between ${WARN.mashLowC} and ${WARN.mashHighC} °C, so the starch may not turn into sugar.`);
    }
    const first = body.mashSteps[0].timeMin;
    if (body.mashSteps.length === 1 && first !== null && first < WARN.mashShortMin) {
      add("mash-short", `A mash of ${first} min may be too short to convert the grain.`);
    }
    const roastKg = mashed.filter((line) => line.colourLovibond >= WARN.roastLovibond).reduce((sum, line) => sum + line.massKg, 0);
    if (roastKg / mashedKg > WARN.roastShare) add("roast", "Roasted malt is a large part of the grain, which can taste harsh.");
  }

  const primary = withFermentationSteps(body).fermentationSteps[0];
  if (primary) {
    const likesHeat = body.yeasts.some((line) => /kveik/i.test(line.name));
    if (!likesHeat && primary.temperatureC > WARN.primaryHotC) {
      add("primary-hot", `${primary.name} at ${primary.temperatureC} °C is hot for most yeast.`, primary.id);
    }
    if (primary.temperatureC < WARN.primaryColdC) {
      add("primary-cold", `${primary.name} at ${primary.temperatureC} °C is cold for most yeast.`, primary.id);
    }
    if (primary.days < WARN.primaryShortDays) {
      add("primary-short", `${primary.name} of ${primary.days} days is short. Check the gravity before moving on.`, primary.id);
    }
  }

  if (body.batchSizeL > 0) {
    const dryG = body.hops.filter((hop) => hop.use === "dryHop").reduce((sum, hop) => sum + hop.massG, 0);
    if (dryG / body.batchSizeL > WARN.dryHopGPerL) add("dry-hop", "That is a very large dry hop for this batch size.");
    const saltG = SALTS.reduce((sum, salt) => sum + body.water.mashSalts[salt] + body.water.spargeSalts[salt], 0);
    if (saltG / body.batchSizeL > WARN.saltGPerL) add("salts", "That is a lot of water salt for this batch size. You may taste it.");
  }
  if (equipment && body.batchSizeL > equipment.batchSizeL * WARN.overEquipment) {
    add("batch-size", `The batch is much larger than the ${equipment.batchSizeL} L set for your equipment. Check that it fits.`);
  }

  if (numbers) {
    const max = equipment?.maxPreBoilL;
    const preBoilL = Math.round(numbers.preBoilL * 10) / 10;
    const mashL = Math.round(numbers.mashL * 10) / 10;
    if (max !== undefined && preBoilL > max) {
      add("pre-boil-volume", `The pre-boil volume is ${preBoilL} L, more than the ${max} L your equipment takes. Make the batch smaller.`);
    }
    if (max !== undefined && mashL > max) {
      add("mash-volume", `The mash water is ${mashL} L, more than the ${max} L your equipment takes.`);
    }
    if (numbers.spargeL < 0) add("sparge", "The mash water is more than the boil needs. Check the mash ratio and batch size.");
    if (numbers.ibu > WARN.ibu) add("ibu", "Bitterness is beyond what most people can taste. Check the hop amounts.");
    if (numbers.og > WARN.og) add("strong", "This is a very strong beer. One pack of yeast may not be enough.");
  }
  return warnings;
}
