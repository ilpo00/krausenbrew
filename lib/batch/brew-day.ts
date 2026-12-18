import type { SaltGrams } from "@krausenbrew/brew-calc";
import { SALTS, type HopLine, type MiscLine, type RecipeBody, withMashSteps, withMisc, withWater } from "../recipe/body";
import type { CalcSnapshot } from "./body";
import { SALT_NAME, amount, hopAmount, miscAmount } from "./format";

export type Step = { id: string; title: string; details: string[] };

function saltDetails(label: string, salts: SaltGrams): string[] {
  const parts = SALTS.filter((salt) => salts[salt] > 0).map((salt) => `${SALT_NAME[salt]} ${amount(salts[salt], "g", 2)}`);
  return parts.length > 0 ? [`${label}: ${parts.join(", ")}`] : [];
}

function hopText(line: HopLine): string {
  return `${line.name} ${hopAmount(line.massG)}`;
}

function hopStep(line: HopLine, title: string, details: string[]): Step {
  return { id: `hop-${line.id}`, title, details };
}

function miscStep(line: MiscLine, suffix: string): Step {
  const notes = line.notes.trim();
  return {
    id: `misc-${line.id}`,
    title: `Add ${line.name.trim()} ${miscAmount(line.amount, line.unit)}${suffix}`,
    details: notes === "" ? [] : [notes],
  };
}

export function generateSteps(source: RecipeBody, calc: CalcSnapshot): Step[] {
  const recipe = withMashSteps(withWater(source));
  const allMisc = withMisc(source).misc;
  const misc = (stage: MiscLine["stage"]) => allMisc.filter((line) => line.stage === stage);
  const { numbers } = calc;
  const steps: Step[] = [];
  const mashHops = recipe.hops.filter((line) => line.use === "mash");
  const mashSalts = saltDetails("Mash salts", recipe.water.mashSalts);
  const spargeSalts = saltDetails("Sparge salts", recipe.water.spargeSalts);

  steps.push({
    id: "mash-water",
    title: `Fill the mash water: ${amount(numbers.mashL, "L")}`,
    details: mashSalts,
  });
  recipe.mashSteps.forEach((step, index) => {
    const time = step.timeMin === null ? "" : ` for ${amount(step.timeMin, "min")}`;
    steps.push({
      id: index === 0 ? "mash" : `mash-${step.id}`,
      title: `Mash at ${amount(step.temperatureC, "°C")}${time}`,
      details: index === 0 ? mashHops.map((line) => `Mash hop: ${hopText(line)}`) : [],
    });
  });
  for (const line of misc("mash")) {
    steps.push(miscStep(line, line.timeMin === null ? "" : ` for ${amount(line.timeMin, "min", 0)}`));
  }
  steps.push({ id: "sparge", title: `Sparge with ${amount(numbers.spargeL, "L")}`, details: spargeSalts });
  steps.push({
    id: "pre-boil",
    title: `Check the pre-boil volume: ${amount(numbers.preBoilL, "L")}`,
    details: ["Take a gravity reading and record it on the batch page."],
  });
  for (const line of recipe.hops.filter((hop) => hop.use === "firstWort")) {
    steps.push(hopStep(line, `First wort hops: ${hopText(line)}`, []));
  }
  steps.push({ id: "boil", title: `Boil for ${amount(recipe.boilTimeMin, "min", 0)}`, details: [] });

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
  for (const line of recipe.hops.filter((hop) => hop.use === "hopStand")) {
    const at = line.temperatureC === null ? "" : ` at ${amount(line.temperatureC, "°C", 0)}`;
    steps.push(hopStep(line, `Whirlpool: ${hopText(line)} for ${amount(line.timeMin, "min", 0)}${at}`, []));
  }

  for (const line of misc("whirlpool")) steps.push(miscStep(line, ""));

  steps.push({ id: "chill", title: `Chill and transfer ${amount(numbers.postBoilL, "L")}`, details: [] });

  if (recipe.yeasts.length > 0) {
    steps.push({ id: "pitch", title: "Pitch the yeast", details: recipe.yeasts.map((line) => line.name) });
  }
  steps.push({ id: "record-og", title: `Record the original gravity: expected ${amount(numbers.og, "SG", 3)}`, details: [] });

  for (const line of recipe.hops.filter((hop) => hop.use === "dryHop")) {
    steps.push(hopStep(line, `Dry hop: ${hopText(line)}`, []));
  }
  for (const line of allMisc.filter((item) => item.stage === "fermentation" || item.stage === "packaging")) {
    steps.push(miscStep(line, ""));
  }
  return steps;
}
