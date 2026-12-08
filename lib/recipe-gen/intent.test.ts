import { describe, expect, it } from "vitest";
import { FIXTURES, PALE_ALE, STOUT } from "./fixtures";
import { validateIntent, type RecipeIntent } from "./intent";

type Loose = Record<string, unknown> & { fermentables: Record<string, unknown>[]; hops: Record<string, unknown>[] };

function stout(change: (intent: Loose) => void): unknown {
  const intent = structuredClone(STOUT) as unknown as Loose;
  change(intent);
  return intent;
}

function paths(input: unknown): string[] {
  const result = validateIntent(input);
  return result.ok ? [] : result.problems.map((problem) => problem.path);
}

describe("validateIntent", () => {
  it.each(Object.entries(FIXTURES))("accepts the fixture for %s", (_prompt, intent) => {
    expect(validateIntent(intent)).toEqual({ ok: true, intent });
  });

  it.each([
    ["fermentables[0].massKg", (intent: Loose) => (intent.fermentables[0].massKg = 4)],
    ["hops[0].massG", (intent: Loose) => (intent.hops[0].massG = 30)],
    ["grams", (intent: Loose) => (intent.grams = 5000)],
    ["targets.kg", (intent: Loose) => ((intent.targets as Record<string, unknown>).kg = 5)],
  ])("rejects the amount key at %s and says the engine computes amounts", (path, change) => {
    const result = validateIntent(stout(change));
    expect(result.ok).toBe(false);
    const problem = !result.ok && result.problems.find((entry) => entry.path === path);
    expect(problem && problem.message).toMatch(/computed by the engine/);
  });

  it.each([
    ["fermentables[0].colour", (intent: Loose) => (intent.fermentables[0].colour = 3)],
    ["style.name", (intent: Loose) => ((intent.style as Record<string, unknown>).name = "Stout")],
    ["mashSteps[0].id", (intent: Loose) => ((intent.mashSteps as Record<string, unknown>[])[0].id = "mash-step-1")],
    ["og", (intent: Loose) => (intent.og = 1.05)],
  ])("rejects the unknown key at %s", (path, change) => {
    expect(paths(stout(change))).toContain(path);
  });

  it("accepts an informational misc amount", () => {
    expect(validateIntent(PALE_ALE).ok).toBe(true);
    expect(PALE_ALE.misc[0].amount).toBe(1);
  });

  const misc = (line: Partial<RecipeIntent["misc"][number]>) => ({ ...PALE_ALE, misc: [{ ...PALE_ALE.misc[0], ...line }] });

  it.each([
    ["null", null, ""],
    ["a string", "a stout", ""],
    ["an array", [STOUT], ""],
    ["an empty object", {}, "name"],
    ["grist shares summing to 90", stout((intent) => (intent.fermentables[0].sharePercent = 70)), "fermentables"],
    ["bitterness shares summing to 120", { ...PALE_ALE, hops: PALE_ALE.hops.map((hop, i) => (i === 0 ? { ...hop, bitternessPercent: 60 } : hop)) }, "hops"],
    ["a dry hop with bitterness 10", { ...PALE_ALE, hops: PALE_ALE.hops.map((hop, i) => (i === 3 ? { ...hop, bitternessPercent: 10 } : hop)) }, "hops[3].bitternessPercent"],
    ["an og of 1.0", { ...STOUT, targets: { ...STOUT.targets, og: 1.0 } }, "targets.og"],
    ["a misc amount above the body's limit", misc({ amount: 1001 }), "misc[0]"],
    ["a misc time at a stage without one", misc({ stage: "packaging", timeMin: 5 }), "misc[0]"],
    ["a boil hop at 0 min", { ...STOUT, hops: [{ ...STOUT.hops[0], timeMin: 0 }] }, "hops[0].timeMin"],
    ["a mash step at 90 °C", { ...STOUT, mashSteps: [{ temperatureC: 90, timeMin: 60 }] }, "mashSteps[0]"],
  ])("returns problems without throwing for %s", (_label, input, path) => {
    const result = validateIntent(input);
    expect(result.ok).toBe(false);
    expect(paths(input)).toContain(path);
  });
});
