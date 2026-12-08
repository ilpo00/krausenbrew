import { describe, expect, it } from "vitest";
import type { EvalPrompt } from "./prompts";
import { renderReport } from "./report";
import { RULES, type PromptScore, type RuleResult } from "./score";

const prompt = (id: string, outcome: "draft" | "refuse" = "draft"): EvalPrompt => ({
  id,
  prompt: id,
  expect: { outcome, clone: false },
  fake: { first: null },
});
const rules = (statuses: Partial<Record<(typeof RULES)[number], RuleResult["status"]>>): RuleResult[] =>
  RULES.map((rule) => ({ rule, status: statuses[rule] ?? "pass", reason: statuses[rule] === "fail" ? `${rule} broke` : "" }));

const numbers = { og: 1.0451, ibu: 38.04, ebc: 70.26, fg: 1.01, abv: 4.6, preBoilL: 28, postBoilL: 25, mashL: 18, spargeL: 12 };
const PROMPTS = [prompt("alpha"), prompt("beta"), prompt("gamma", "refuse")];
const SCORED: PromptScore[] = [
  { rules: rules({ refusal: "n/a" }), metrics: { tokens: null, costUsd: null, latencyMs: 0 }, numbers, retryCount: 0 },
  {
    rules: rules({ "ids-first": "fail", refusal: "n/a" }),
    metrics: { tokens: 1500, costUsd: 0.0123, latencyMs: 812 },
    numbers: null,
    retryCount: 1,
  },
  {
    rules: rules({ schema: "n/a", "ids-first": "n/a", "ids-final": "n/a", "targets-first": "n/a", "targets-final": "n/a", clone: "n/a" }),
    metrics: { tokens: null, costUsd: null, latencyMs: 0 },
    numbers: null,
    retryCount: 0,
  },
];

const tableRows = (report: string) => report.split("\n").filter((line) => /^\| (alpha|beta|gamma) /.test(line));

describe("renderReport", () => {
  it("gives one row per prompt, in order", () => {
    expect(tableRows(renderReport("fake", PROMPTS, SCORED)).map((line) => line.split(" | ")[0])).toEqual(["| alpha", "| beta", "| gamma"]);
  });

  it("formats numbers, missing numbers, usage and failure reasons", () => {
    const [alpha, beta] = tableRows(renderReport("x", PROMPTS, SCORED));
    expect(alpha).toContain("| 1.045 | 38.0 | 70.3 | 0 | not reported | not reported | 0 | – |");
    expect(beta).toContain("| – | – | – | 1 | 1500 | 0.0123 | 812 | ids-first: ids-first broke |");
  });

  it("counts passes and rates per rule, leaving n/a out", () => {
    const report = renderReport("x", PROMPTS, SCORED);
    expect(report).toContain("| schema | 2 | 2 | 100 % |");
    expect(report).toContain("| ids-first | 1 | 2 | 50 % |");
    expect(report).toContain("| refusal | 1 | 1 | 100 % |");
  });

  it("says the run checks the harness only for fake", () => {
    expect(renderReport("fake", PROMPTS, SCORED)).toContain("checks the harness, not any model");
    expect(renderReport("other", PROMPTS, SCORED)).not.toContain("checks the harness");
  });

  it("states the run's fixed inputs and tolerances", () => {
    const report = renderReport("fake", PROMPTS, SCORED);
    expect(report).toContain("Brew Monk 30 L");
    expect(report).toContain("4 g/L");
    expect(report).toContain("OG 0.003, IBU 3 and EBC 4");
  });

  it("is byte-identical for the same input", () => {
    expect(renderReport("fake", PROMPTS, structuredClone(SCORED))).toBe(renderReport("fake", PROMPTS, SCORED));
  });
});
