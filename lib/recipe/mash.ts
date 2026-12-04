import { MASH_STEPS_MAX, MASH_STEPS_MIN, withMashSteps, type MashStepLine, type RecipeBody } from "./body";

export function addMashStep(body: RecipeBody, id: string): RecipeBody {
  const steps = withMashSteps(body).mashSteps;
  if (steps.length >= MASH_STEPS_MAX) return body;
  const last = steps[steps.length - 1];
  return { ...body, mashSteps: [...steps, { id, temperatureC: last.temperatureC, timeMin: null }] };
}

export function updateMashStep(body: RecipeBody, id: string, patch: Partial<Omit<MashStepLine, "id">>): RecipeBody {
  const steps = withMashSteps(body).mashSteps;
  return { ...body, mashSteps: steps.map((step) => (step.id === id ? { ...step, ...patch } : step)) };
}

export function removeMashStep(body: RecipeBody, id: string): RecipeBody {
  const steps = withMashSteps(body).mashSteps;
  if (steps.length <= MASH_STEPS_MIN || !steps.some((step) => step.id === id)) return body;
  return { ...body, mashSteps: steps.filter((step) => step.id !== id) };
}

export function moveMashStep(body: RecipeBody, id: string, offset: -1 | 1): RecipeBody {
  const steps = [...withMashSteps(body).mashSteps];
  const from = steps.findIndex((step) => step.id === id);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= steps.length) return body;
  [steps[from], steps[to]] = [steps[to], steps[from]];
  return { ...body, mashSteps: steps };
}
