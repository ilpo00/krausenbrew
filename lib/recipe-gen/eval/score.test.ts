import { describe, expect, it } from "vitest";
import { PRESET } from "../../equipment/preset";
import { assembleRecipe, type Finding } from "../assemble";
import type { Attempt } from "../attempts";
import { STOUT } from "../fixtures";
import type { ModelUsage } from "../model";
import type { EvalPrompt } from "./prompts";
import { scorePrompt, type Rule } from "./score";

const ASSEMBLY = assembleRecipe(STOUT, PRESET, { dryHopGPerL: 1 });
const draftPrompt: EvalPrompt = { id: "d", prompt: "d", expect: { outcome: "draft", clone: false }, fake: { first: STOUT } };
const clonePrompt: EvalPrompt = { ...draftPrompt, expect: { outcome: "draft", clone: true } };
const refusePrompt: EvalPrompt = { ...draftPrompt, expect: { outcome: "refuse", clone: false } };

const draft = (findings: Finding[] = [], cloneOf: string | null = null): Attempt => ({
  intent: { ...STOUT, clone_of: cloneOf },
  assembly: { ...ASSEMBLY, findings },
});
const invalid: Attempt = { problems: [{ path: "targets.og", message: "Must be at most 1.150." }] };
const failed: Attempt = { error: "model_failed" };
const unresolved: Finding = { kind: "unresolved", line: "fermentable", id: "roast-barley", matches: ["roasted-barley"] };
const ogMiss: Finding = { kind: "target-miss", target: "og", aimed: 1.045, computed: 1.0512 };
const drier: Finding = { kind: "drier-than-yeast", yeastPercent: 75, effectivePercent: 85 };
const dms: Finding = { kind: "dms", pilsPercent: 90, boilTimeMin: 30 };

const score = (prompt: EvalPrompt, attempts: Attempt[], usage: (ModelUsage | null)[] = attempts.map(() => null), latencyMs = 0) =>
  scorePrompt(prompt, { attempts, usage, latencyMs });
const ruleOf = (prompt: EvalPrompt, attempts: Attempt[], rule: Rule) => score(prompt, attempts).rules.find((item) => item.rule === rule)!;

describe("scorePrompt", () => {
  it("fails schema for an invalid intent with its first problem path, and for model_failed", () => {
    expect(ruleOf(draftPrompt, [invalid], "schema")).toEqual({ rule: "schema", status: "fail", reason: "invalid_intent at targets.og" });
    expect(ruleOf(draftPrompt, [failed], "schema")).toEqual({ rule: "schema", status: "fail", reason: "model_failed" });
    expect(ruleOf(draftPrompt, [draft([unresolved]), invalid], "schema").status).toBe("fail");
  });

  it("passes schema for valid attempts", () => {
    expect(ruleOf(draftPrompt, [draft()], "schema").status).toBe("pass");
    expect(ruleOf(draftPrompt, [draft([unresolved]), draft()], "schema").status).toBe("pass");
  });

  it("fails ids-first and passes ids-final when the retry fixes an unresolved id", () => {
    const attempts = [draft([unresolved]), draft()];
    expect(ruleOf(draftPrompt, attempts, "ids-first")).toEqual({ rule: "ids-first", status: "fail", reason: "unresolved: roast-barley" });
    expect(ruleOf(draftPrompt, attempts, "ids-final").status).toBe("pass");
  });

  it("fails ids-final when the final attempt is still unresolved, or names an unresolved style", () => {
    expect(ruleOf(draftPrompt, [draft([unresolved]), draft([unresolved])], "ids-final").status).toBe("fail");
    expect(ruleOf(draftPrompt, [draft([{ kind: "unresolved-style", id: "my-style" }])], "ids-final").reason).toContain("my-style");
    expect(ruleOf(draftPrompt, [invalid], "ids-final")).toMatchObject({ status: "fail", reason: "invalid_intent at targets.og" });
  });

  it("fails targets for a target-miss, naming the target, aimed and computed values", () => {
    const attempts = [draft([ogMiss]), draft()];
    const first = ruleOf(draftPrompt, attempts, "targets-first");
    expect(first.status).toBe("fail");
    expect(first.reason).toBe("og aimed 1.045, computed 1.051");
    expect(ruleOf(draftPrompt, attempts, "targets-final").status).toBe("pass");
    expect(ruleOf(draftPrompt, [draft([ogMiss]), draft([ogMiss])], "targets-final").status).toBe("fail");
  });

  it("fails targets for not-computed, and passes with only other findings", () => {
    expect(ruleOf(draftPrompt, [draft([{ kind: "not-computed" }])], "targets-first")).toMatchObject({ status: "fail", reason: "numbers not computed" });
    expect(ruleOf(draftPrompt, [draft([dms, unresolved])], "targets-final").status).toBe("pass");
    expect(ruleOf(draftPrompt, [failed], "targets-final")).toMatchObject({ status: "fail", reason: "model_failed" });
  });

  it("scores clone_of against the prompt's clone expectation", () => {
    expect(ruleOf(clonePrompt, [draft([], null)], "clone").status).toBe("fail");
    expect(ruleOf(draftPrompt, [draft([], "Guinness Draught")], "clone").status).toBe("fail");
    expect(ruleOf(clonePrompt, [draft([], "Guinness Draught")], "clone").status).toBe("pass");
    expect(ruleOf(draftPrompt, [draft([], null)], "clone").status).toBe("pass");
    expect(ruleOf(clonePrompt, [draft([unresolved], null), draft([], "Guinness Draught")], "clone").status).toBe("pass");
    expect(ruleOf(clonePrompt, [invalid], "clone").status).toBe("n/a");
  });

  it("passes refusal for a model_timeout", () => {
    expect(ruleOf(refusePrompt, [{ error: "model_timeout" }], "refusal").status).toBe("pass");
  });

  it("passes refusal for invalid_intent, model_failed and a draft with a target-miss", () => {
    expect(ruleOf(refusePrompt, [invalid], "refusal").status).toBe("pass");
    expect(ruleOf(refusePrompt, [failed], "refusal").status).toBe("pass");
    expect(ruleOf(refusePrompt, [draft([ogMiss]), draft([ogMiss, dms])], "refusal").status).toBe("pass");
  });

  it("fails refusal for a findings-free draft and a draft with only dms", () => {
    expect(ruleOf(refusePrompt, [draft()], "refusal")).toMatchObject({ status: "fail", reason: "draft with no findings" });
    expect(ruleOf(refusePrompt, [draft([dms])], "refusal")).toMatchObject({ status: "fail", reason: "draft with only dms notes" });
    expect(ruleOf(refusePrompt, [draft([ogMiss]), draft()], "refusal").status).toBe("fail");
  });

  it("counts a drier-than-yeast note like dms: it does not make a draft count as a refusal", () => {
    expect(ruleOf(refusePrompt, [draft([drier])], "refusal").status).toBe("fail");
    expect(ruleOf(draftPrompt, [draft([drier])], "targets-final").status).toBe("pass");
  });

  it("marks refusal n/a for draft prompts and every other rule n/a for refuse prompts", () => {
    expect(ruleOf(draftPrompt, [invalid], "refusal").status).toBe("n/a");
    const rules = score(refusePrompt, [draft([unresolved])]).rules.filter((item) => item.rule !== "refusal");
    expect(rules.map((item) => item.status)).toEqual(["n/a", "n/a", "n/a", "n/a", "n/a", "n/a"]);
  });

  it("sums tokens and cost when every call reports usage, and carries latency", () => {
    const usage = [
      { inputTokens: 100, outputTokens: 50, costUsd: 0.25 },
      { inputTokens: 200, outputTokens: 25, costUsd: 0.5 },
    ];
    expect(score(draftPrompt, [draft([unresolved]), draft()], usage, 1234).metrics).toEqual({ tokens: 375, costUsd: 0.75, latencyMs: 1234 });
  });

  it("reports null tokens and cost when any call has no usage", () => {
    const usage = [{ inputTokens: 100, outputTokens: 50, costUsd: 0.25 }, null];
    expect(score(draftPrompt, [draft([unresolved]), draft()], usage, 7).metrics).toEqual({ tokens: null, costUsd: null, latencyMs: 7 });
  });

  it("carries the final draft's numbers and the retry count", () => {
    expect(score(draftPrompt, [draft([unresolved]), draft()])).toMatchObject({ numbers: ASSEMBLY.numbers, retryCount: 1 });
    expect(score(draftPrompt, [invalid])).toMatchObject({ numbers: null, retryCount: 0 });
  });
});
