import { DeepSeekModel } from "../deepseek";
import type { RecipeModel } from "../model";
import { createEvalFake } from "./fake";

export type EvalModel = { create: () => RecipeModel; fixedClock: boolean; requiredEnv?: string[] };

export type EvalArgs = { ok: true; id: string } | { ok: false; message: string };

export const EVAL_MODELS: Record<string, EvalModel> = {
  fake: { create: () => createEvalFake(), fixedClock: true },
  "deepseek-flash": {
    create: () => new DeepSeekModel({ apiKey: process.env.DEEPSEEK_API_KEY }),
    fixedClock: false,
    requiredEnv: ["DEEPSEEK_API_KEY"],
  },
};

export function parseEvalArgs(argv: string[]): EvalArgs {
  const known = `Known models: ${Object.keys(EVAL_MODELS).join(", ")}.`;
  const index = argv.indexOf("--model");
  const id = index === -1 ? undefined : argv[index + 1];
  if (id === undefined || id.startsWith("--")) return { ok: false, message: `Missing --model <id>. ${known}` };
  if (!Object.hasOwn(EVAL_MODELS, id)) return { ok: false, message: `Unknown model "${id}". ${known}` };
  return { ok: true, id };
}
