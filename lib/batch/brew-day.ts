import type { SaltGrams } from "@krausenbrew/brew-calc";
import { SALTS, type HopLine, type RecipeBody, withMashSteps, withWater } from "../recipe/body";
import type { CalcSnapshot } from "./body";
import { SALT_NAME, amount } from "./format";

export type Step = { id: string; title: string; details: string[] };

function saltDetails(label: string, salts: SaltGrams): string[] {
  const parts = SALTS.filter((salt) => salts[salt] > 0).map((salt) => `${SALT_NAME[salt]} ${amount(salts[salt], "g", 2)}`);
  return parts.length > 0 ? [`${label}: ${parts.join(", ")}`] : [];
}

function hopText(line: HopLine): string {
  return `${line.name} ${amount(line.massG, "g")}`;
}

function hopStep(line: HopLine, title: string, details: string[]): Step {
  return { id: `hop-${line.id}`, title, details };
}

export function generateSteps(source: RecipeBody, calc: CalcSnapshot): Step[] {
  const recipe = withMashSteps(withWater(source));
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

  const boilHops = recipe.hops.filter((hop) => hop.use === "boil").sort((a, b) => b.timeMin - a.timeMin);
  for (const line of boilHops) {
    steps.push(hopStep(line, `Add ${hopText(line)} at ${amount(line.timeMin, "min", 0)}`, []));
  }
  for (const line of recipe.hops.filter((hop) => hop.use === "hopStand")) {
    const at = line.temperatureC === null ? "" : ` at ${amount(line.temperatureC, "°C", 0)}`;
    steps.push(hopStep(line, `Hop stand: ${hopText(line)} for ${amount(line.timeMin, "min", 0)}${at}`, []));
  }

  steps.push({ id: "chill", title: `Chill and transfer ${amount(numbers.postBoilL, "L")}`, details: [] });

  if (recipe.yeasts.length > 0) {
    steps.push({ id: "pitch", title: "Pitch the yeast", details: recipe.yeasts.map((line) => line.name) });
  }
  steps.push({ id: "record-og", title: `Record the original gravity: expected ${amount(numbers.og, "SG", 3)}`, details: [] });

  for (const line of recipe.hops.filter((hop) => hop.use === "dryHop")) {
    steps.push(hopStep(line, `Dry hop: ${hopText(line)}`, []));
  }
  return steps;
}
