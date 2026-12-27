import { catalog, type CatalogItem, type IngredientType, type Starter } from "@krausenbrew/catalog";
import { DEFAULT_MASH_STEP_ID, DEFAULT_MASH_TIME_MIN, newRecipeBody, type FermentableLine, type HopLine, type RecipeBody, type YeastLine } from "./body";
import { roundHopG, roundKg } from "../batch/format";
import { newLine } from "./edit";

function item(type: IngredientType, id: string): CatalogItem {
  const found = catalog.find((entry) => entry.type === type && entry.id === id);
  if (!found) throw new Error(`${id} is not a catalogue ${type}`);
  return found;
}

export function starterToBody(starter: Starter): RecipeBody {
  const body = newRecipeBody(starter.name);
  const fermentables = starter.fermentables.map((line, index): FermentableLine => {
    const base = newLine(item("fermentable", line.id), `f-${index + 1}`, body.boilTimeMin) as FermentableLine;
    return { ...base, massKg: roundKg(line.massKg), use: line.use ?? base.use };
  });
  const hops = starter.hops.map((line, index): HopLine => {
    const base = newLine(item("hop", line.id), `h-${index + 1}`, body.boilTimeMin) as HopLine;
    return { ...base, massG: roundHopG(line.massG), use: line.use, timeMin: line.timeMin };
  });
  const yeasts = [newLine(item("yeast", starter.yeast), "y-1", body.boilTimeMin) as YeastLine];
  const fermentationSteps = (starter.fermentationSteps ?? []).map((step, index) => ({ id: `x-${index + 1}`, ...step }));
  return {
    ...body,
    ...(fermentationSteps.length > 0 && { fermentationSteps }),
    fermentables,
    hops,
    yeasts,
    mashSteps: [{ id: DEFAULT_MASH_STEP_ID, temperatureC: starter.mashTemperatureC, timeMin: DEFAULT_MASH_TIME_MIN }],
  };
}
