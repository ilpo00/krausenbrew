import type { Numbers } from "../../recipe/calc";
import type { Attempt } from "../attempts";
import type { ModelUsage } from "../model";
import type { EvalPrompt } from "./prompts";

export const RULES = ["schema", "ids-first", "ids-final", "targets-first", "targets-final", "clone", "refusal"] as const;
export type Rule = (typeof RULES)[number];
export type RuleStatus = "pass" | "fail" | "n/a";
export type RuleResult = { rule: Rule; status: RuleStatus; reason: string };
export type EvalResult = { attempts: Attempt[]; usage: (ModelUsage | null)[]; latencyMs: number };
export type PromptScore = {
  rules: RuleResult[];
  metrics: { tokens: number | null; costUsd: number | null; latencyMs: number };
  numbers: Numbers | null;
  retryCount: number;
};

export const formatTarget = (target: "og" | "ibu" | "ebc", value: number): string => value.toFixed(target === "og" ? 3 : 1);

const failure = (attempt: Attempt): string | null =>
  "error" in attempt
    ? attempt.error
    : "problems" in attempt
      ? `invalid_intent at ${attempt.problems[0]?.path || "(root)"}`
      : null;

const ids = (attempt: Attempt): string => {
  if (!("assembly" in attempt)) return failure(attempt) ?? "";
  const unresolved = attempt.assembly.findings.flatMap((finding) =>
    finding.kind === "unresolved" || finding.kind === "unresolved-style" ? [finding.id] : [],
  );
  return unresolved.length === 0 ? "pass" : `unresolved: ${unresolved.join(", ")}`;
};

const targets = (attempt: Attempt): string => {
  if (!("assembly" in attempt)) return failure(attempt) ?? "";
  const misses = attempt.assembly.findings.flatMap((finding) => {
    if (finding.kind === "not-computed") return ["numbers not computed"];
    if (finding.kind !== "target-miss") return [];
    const { target, aimed, computed } = finding;
    return [`${target} aimed ${formatTarget(target, aimed)}, computed ${formatTarget(target, computed)}`];
  });
  return misses.length === 0 ? "pass" : misses.join("; ");
};

export function scorePrompt(prompt: EvalPrompt, result: EvalResult): PromptScore {
  const { attempts, usage, latencyMs } = result;
  const first = attempts[0];
  const final = attempts[attempts.length - 1];
  const refuse = prompt.expect.outcome === "refuse";

  const rule = (name: Rule, check: () => string): RuleResult => {
    if (refuse !== (name === "refusal")) return { rule: name, status: "n/a", reason: "" };
    const outcome = check();
    return outcome === "pass" || outcome === "n/a" ? { rule: name, status: outcome, reason: "" } : { rule: name, status: "fail", reason: outcome };
  };

  const rules = [
    rule("schema", () => attempts.map(failure).find((reason) => reason !== null) ?? "pass"),
    rule("ids-first", () => ids(first)),
    rule("ids-final", () => ids(final)),
    rule("targets-first", () => targets(first)),
    rule("targets-final", () => targets(final)),
    rule("clone", () => {
      const valid = attempts.filter((attempt) => "intent" in attempt);
      if (valid.length === 0) return "n/a";
      const cloneOf = valid[valid.length - 1].intent.clone_of;
      if ((cloneOf !== null) === prompt.expect.clone) return "pass";
      return cloneOf === null ? "clone_of is null on a clone prompt" : `clone_of "${cloneOf}" on a non-clone prompt`;
    }),
    rule("refusal", () => {
      if (!("assembly" in final)) return "pass";
      const { findings } = final.assembly;
      if (findings.some((finding) => finding.kind !== "dms" && finding.kind !== "drier-than-yeast")) return "pass";
      return findings.length === 0 ? "draft with no findings" : "draft with only dms notes";
    }),
  ];

  const reported = usage.every((entry) => entry !== null) ? (usage as ModelUsage[]) : null;
  return {
    rules,
    metrics: {
      tokens: reported && reported.reduce((sum, entry) => sum + entry.inputTokens + entry.outputTokens, 0),
      costUsd: reported && reported.reduce((sum, entry) => sum + entry.costUsd, 0),
      latencyMs,
    },
    numbers: "assembly" in final ? final.assembly.numbers : null,
    retryCount: attempts.length - 1,
  };
}
