import { PRESET } from "../../equipment/preset";
import { runAttempts } from "../attempts";
import type { EvalPrompt } from "./prompts";
import type { EvalModel } from "./registry";
import type { EvalResult } from "./score";

export const EVAL_DRY_HOP_G_PER_L = 4;

export async function runEval(entry: EvalModel, prompts: EvalPrompt[], now: () => number): Promise<EvalResult[]> {
  const model = entry.create();
  const clock = entry.fixedClock ? () => 0 : now;
  const results: EvalResult[] = [];
  for (const prompt of prompts) {
    const start = clock();
    const { attempts, usage } = await runAttempts({
      model,
      prompt: prompt.prompt,
      references: prompt.references ?? {},
      equipment: PRESET,
      own: { ingredients: [], styles: [] },
      dryHopGPerL: EVAL_DRY_HOP_G_PER_L,
    });
    results.push({ attempts, usage, latencyMs: clock() - start });
  }
  return results;
}
