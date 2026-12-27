import type { SaltGrams } from "@krausenbrew/brew-calc";
import { DEFAULT_MASH_TIME_MIN, SALTS, type FermentableLine, type HopLine, type MiscLine, type RecipeBody, withFermentationSteps, withMashSteps, withMisc, withWater } from "../recipe/body";
import type { CalcSnapshot } from "./body";
import { SALT_NAME, amount, hopAmount, kgAmount, miscAmount } from "./format";

export type Step = { id: string; title: string; details: string[]; amount?: string };

function saltDetails(label: string, salts: SaltGrams): string[] {
  const parts = SALTS.filter((salt) => salts[salt] > 0).map((salt) => `${SALT_NAME[salt]} ${amount(salts[salt], "g", 2)}`);
  return parts.length > 0 ? [`${label}: ${parts.join(", ")}`] : [];
}

function hopText(line: HopLine): string {
  return `${line.name} ${hopAmount(line.massG)}`;
}

function fermentableText(line: FermentableLine): string {
  return `${line.name} ${kgAmount(line.massKg)}`;
}

function hopStep(line: HopLine, title: string, details: string[]): Step {
  return { id: `hop-${line.id}`, title, details, amount: hopAmount(line.massG) };
}

function miscStep(line: MiscLine, suffix: string): Step {
  const notes = line.notes.trim();
  const quantity = miscAmount(line.amount, line.unit);
  return {
    id: `misc-${line.id}`,
    title: `Add ${line.name.trim()} ${quantity}${suffix}`,
    details: notes === "" ? [] : [notes],
    amount: quantity,
  };
}

export function generateSteps(source: RecipeBody, calc: CalcSnapshot): Step[] {
  const recipe = withMashSteps(withWater(source));
  const { fermentationSteps } = withFermentationSteps(source);
  const allMisc = withMisc(source).misc;
  const misc = (stage: MiscLine["stage"]) => allMisc.filter((line) => line.stage === stage);
  const { numbers } = calc;
  const steps: Step[] = [];
  const mashHops = recipe.hops.filter((line) => line.use === "mash");
  const mashSalts = saltDetails("Mash salts", recipe.water.mashSalts);
  const spargeSalts = saltDetails("Sparge salts", recipe.water.spargeSalts);

  const mashWater = amount(numbers.mashL, "L");
  steps.push({
    id: "mash-water",
    title: `Fill the mash water: ${mashWater}`,
    details: mashSalts,
    amount: mashWater,
  });
  const grain = recipe.fermentables.filter((line) => line.use === "mash" || line.use === "steep");
  if (grain.length > 0) {
    steps.push({ id: "grain", title: "Add the grain", details: grain.map(fermentableText) });
  }
  recipe.mashSteps.forEach((step, index) => {
    const timeMin = step.timeMin ?? (index === 0 ? DEFAULT_MASH_TIME_MIN : null);
    const time = timeMin === null ? "" : ` for ${amount(timeMin, "min")}`;
    const temperature = amount(step.temperatureC, "°C");
    steps.push({
      id: index === 0 ? "mash" : `mash-${step.id}`,
      title: `Mash at ${temperature}${time}`,
      details: index === 0 ? mashHops.map((line) => `Mash hop: ${hopText(line)}`) : [],
      amount: temperature,
    });
  });
  for (const line of misc("mash")) {
    steps.push(miscStep(line, line.timeMin === null ? "" : ` for ${amount(line.timeMin, "min", 0)}`));
  }
  const spargeWater = amount(numbers.spargeL, "L");
  steps.push({ id: "sparge", title: `Sparge with ${spargeWater}`, details: spargeSalts, amount: spargeWater });
  const preBoil = amount(numbers.preBoilL, "L");
  steps.push({
    id: "pre-boil",
    title: `Check the pre-boil volume: ${preBoil}`,
    details: ["Take a gravity reading and record it on the batch page."],
    amount: preBoil,
  });
  for (const line of recipe.hops.filter((hop) => hop.use === "firstWort")) {
    steps.push(hopStep(line, `First wort hops: ${hopText(line)}`, []));
  }
  const extract = recipe.fermentables.filter((line) => line.use === "extract");
  if (extract.length > 0) {
    steps.push({ id: "grain-extract", title: "Add the extract", details: extract.map(fermentableText) });
  }
  const boilTime = amount(recipe.boilTimeMin, "min", 0);
  steps.push({ id: "boil", title: `Boil for ${boilTime}`, details: [], amount: boilTime });

  const boilMisc = misc("boil");
  for (const line of boilMisc.filter((item) => item.timeMin === null)) steps.push(miscStep(line, ""));
  const timed = [
    ...recipe.hops
      .filter((hop) => hop.use === "boil")
      .map((line) => {
        const title = `Add ${hopText(line)} at ${amount(line.timeMin, "min", 0)}`;
        return { minutes: line.timeMin, step: hopStep(line, title, []) };
      }),
    ...boilMisc.flatMap((line) => {
      if (line.timeMin === null) return [];
      return [{ minutes: line.timeMin, step: miscStep(line, ` at ${amount(line.timeMin, "min", 0)}`) }];
    }),
  ].sort((a, b) => b.minutes - a.minutes);
  for (const item of timed) steps.push(item.step);
  for (const line of recipe.fermentables.filter((item) => item.use === "late")) {
    steps.push({ id: `late-${line.id}`, title: `Add ${fermentableText(line)} at flameout`, details: [], amount: kgAmount(line.massKg) });
  }
  for (const line of recipe.hops.filter((hop) => hop.use === "hopStand")) {
    const at = line.temperatureC === null ? "" : ` at ${amount(line.temperatureC, "°C", 0)}`;
    steps.push(hopStep(line, `Whirlpool: ${hopText(line)} for ${amount(line.timeMin, "min", 0)}${at}`, []));
  }

  for (const line of misc("whirlpool")) steps.push(miscStep(line, ""));

  const postBoil = amount(numbers.postBoilL, "L");
  steps.push({ id: "chill", title: `Chill and transfer ${postBoil}`, details: [], amount: postBoil });

  const og = amount(numbers.og, "SG", 3);
  steps.push({ id: "record-og", title: `Record the original gravity: expected ${og}`, details: [], amount: og });
  if (recipe.yeasts.length > 0) {
    steps.push({ id: "pitch", title: "Pitch the yeast", details: recipe.yeasts.map((line) => line.name) });
  }
  const fermentation = fermentationSteps.map((step): Step => {
    const days = amount(step.days, step.days === 1 ? "day" : "days");
    const temperature = amount(step.temperatureC, "°C");
    return { id: `ferm-${step.id}`, title: `${step.name}: ${temperature} for ${days}`, details: [], amount: temperature };
  });
  const dryHops = recipe.hops
    .filter((hop) => hop.use === "dryHop")
    .map((line) => hopStep(line, `Dry hop: ${hopText(line)}`, ["At the end of primary"]));
  steps.push(...fermentation.slice(0, 1), ...dryHops, ...fermentation.slice(1));
  for (const line of allMisc.filter((item) => item.stage === "fermentation" || item.stage === "packaging")) {
    steps.push(miscStep(line, ""));
  }
  return steps;
}
