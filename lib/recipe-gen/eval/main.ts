import { EVAL_PROMPTS } from "./prompts";
import { EVAL_MODELS, parseEvalArgs } from "./registry";
import { renderReport } from "./report";
import { runEval } from "./run";
import { scorePrompt } from "./score";

export const REPORT_DIR = "docs/v2/recipe-creator/eval";

export type MainIo = { write: (path: string, text: string) => void; log: (message: string) => void };

export async function main(argv: string[], { write, log }: MainIo, now: () => number = Date.now): Promise<number> {
  const args = parseEvalArgs(argv);
  if (!args.ok) {
    log(args.message);
    return 1;
  }
  const results = await runEval(EVAL_MODELS[args.id], EVAL_PROMPTS, now);
  const scored = EVAL_PROMPTS.map((prompt, index) => scorePrompt(prompt, results[index]));
  const path = `${REPORT_DIR}/${args.id}.md`;
  write(path, renderReport(args.id, EVAL_PROMPTS, scored));
  log(`Wrote ${path}`);
  return 0;
}
