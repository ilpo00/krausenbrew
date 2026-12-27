import { FERMENTATION_STEPS_MAX, withFermentationSteps, type FermentationStep, type RecipeBody } from "./body";

export function fermentationDays(body: RecipeBody): number {
  return withFermentationSteps(body).fermentationSteps.reduce((sum, step) => sum + step.days, 0);
}

export function addFermentationStep(body: RecipeBody, id: string): RecipeBody {
  const steps = withFermentationSteps(body).fermentationSteps;
  if (steps.length >= FERMENTATION_STEPS_MAX) return body;
  return { ...body, fermentationSteps: [...steps, { id, name: "Primary", temperatureC: 20, days: 7 }] };
}

export function updateFermentationStep(
  body: RecipeBody,
  id: string,
  patch: Partial<Omit<FermentationStep, "id">>,
): RecipeBody {
  const steps = withFermentationSteps(body).fermentationSteps;
  return { ...body, fermentationSteps: steps.map((step) => (step.id === id ? { ...step, ...patch } : step)) };
}

export function removeFermentationStep(body: RecipeBody, id: string): RecipeBody {
  const steps = withFermentationSteps(body).fermentationSteps;
  if (!steps.some((step) => step.id === id)) return body;
  return { ...body, fermentationSteps: steps.filter((step) => step.id !== id) };
}

export function moveFermentationStep(body: RecipeBody, id: string, offset: -1 | 1): RecipeBody {
  const steps = [...withFermentationSteps(body).fermentationSteps];
  const from = steps.findIndex((step) => step.id === id);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= steps.length) return body;
  [steps[from], steps[to]] = [steps[to], steps[from]];
  return { ...body, fermentationSteps: steps };
}
