import type { GenerateRequest, RecipeModel } from "../model";
import { EVAL_PROMPTS, type EvalPrompt } from "./prompts";

export function createEvalFake(prompts: EvalPrompt[] = EVAL_PROMPTS): RecipeModel {
  return {
    async generate(request: GenerateRequest): Promise<unknown> {
      const entry = prompts.find((item) => item.prompt === request.prompt);
      if (!entry) throw new Error(`No eval prompt "${request.prompt}"`);
      return structuredClone(request.findings && entry.fake.retry !== undefined ? entry.fake.retry : entry.fake.first);
    },
  };
}
