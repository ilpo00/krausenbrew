import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STOUT } from "../fixtures";
import { EVAL_PROMPTS } from "./prompts";
import { EVAL_MODELS } from "./registry";
import { renderReport } from "./report";
import { runEval } from "./run";
import { scorePrompt } from "./score";

const ticking = (step: number) => {
  let time = 1000;
  return () => (time += step);
};

describe("runEval", () => {
  it("reports latency from the injected clock", async () => {
    const entry = { create: () => ({ generate: async () => STOUT }), fixedClock: false };
    const results = await runEval(entry, EVAL_PROMPTS.slice(0, 2), ticking(25));
    expect(results.map((result) => result.latencyMs)).toEqual([25, 25]);
  });

  it("reports 0 latency for a fixed-clock entry", async () => {
    const results = await runEval(EVAL_MODELS.fake, EVAL_PROMPTS, ticking(25));
    expect(results.every((result) => result.latencyMs === 0)).toBe(true);
  });

  it("matches the committed fake report, with the retry and refusal outcomes", async () => {
    const results = await runEval(EVAL_MODELS.fake, EVAL_PROMPTS, Date.now);
    const scored = EVAL_PROMPTS.map((prompt, index) => scorePrompt(prompt, results[index]));
    expect(readFileSync("docs/v2/recipe-creator/eval/fake.md", "utf8")).toBe(renderReport("fake", EVAL_PROMPTS, scored));

    const failures = EVAL_PROMPTS.flatMap((prompt, index) =>
      scored[index].rules.filter((result) => result.status === "fail").map((result) => `${prompt.id} ${result.rule}`),
    );
    expect(failures).toEqual(["hazy-ipa-retry ids-first"]);
    const statusOf = (id: string, rule: string) =>
      scored[EVAL_PROMPTS.findIndex((prompt) => prompt.id === id)].rules.find((result) => result.rule === rule)!.status;
    expect(statusOf("hazy-ipa-retry", "ids-final")).toBe("pass");
    expect(statusOf("impossible-lager", "refusal")).toBe("pass");
  });
});
