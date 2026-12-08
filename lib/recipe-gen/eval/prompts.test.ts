import { catalog } from "@krausenbrew/catalog";
import { describe, expect, it } from "vitest";
import { validateIntent, type RecipeIntent } from "../intent";
import { EVAL_PROMPTS } from "./prompts";

const intent = (value: unknown) => value as RecipeIntent;
const has = (type: string, id: string) => catalog.some((item) => item.type === type && item.id === id);
const ids = (value: RecipeIntent) => [
  ...value.fermentables.map((line) => ["fermentable", line.id]),
  ...value.hops.map((line) => ["hop", line.id]),
  ["yeast", value.yeast],
];

describe("EVAL_PROMPTS", () => {
  it("has at least 12 prompts with unique kebab-case ids", () => {
    expect(EVAL_PROMPTS.length).toBeGreaterThanOrEqual(12);
    const ids = EVAL_PROMPTS.map((prompt) => prompt.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("has a refuse prompt, two clone prompts with one stout, a leftover-hops prompt and a low-alcohol prompt", () => {
    expect(EVAL_PROMPTS.some((prompt) => prompt.expect.outcome === "refuse")).toBe(true);
    const clones = EVAL_PROMPTS.filter((prompt) => prompt.expect.clone);
    expect(clones.length).toBeGreaterThanOrEqual(2);
    expect(clones.some((prompt) => intent(prompt.fake.first).fermentables.some((line) => line.id === "roasted-barley"))).toBe(true);
    const leftover = EVAL_PROMPTS.filter((prompt) => (prompt.references?.ingredients?.length ?? 0) > 0);
    expect(leftover.length).toBeGreaterThan(0);
    for (const prompt of leftover) {
      const onHand = prompt.references!.ingredients!.map((item) => item.id);
      for (const hop of intent(prompt.fake.first).hops) expect(onHand).toContain(hop.id);
    }
    expect(EVAL_PROMPTS.some((prompt) => intent(prompt.fake.first).targets.og <= 1.03)).toBe(true);
  });

  it("has exactly one retry prompt", () => {
    expect(EVAL_PROMPTS.filter((prompt) => prompt.fake.retry !== undefined)).toHaveLength(1);
  });

  it.each(EVAL_PROMPTS.filter((prompt) => prompt.expect.outcome === "draft").map((prompt) => [prompt.id, prompt] as const))(
    "gives %s valid fake intents with catalogue ids, except the planted misspelling",
    (_id, prompt) => {
      const intents = [prompt.fake.first, ...(prompt.fake.retry === undefined ? [] : [prompt.fake.retry])];
      for (const value of intents) expect(validateIntent(value)).toMatchObject({ ok: true });
      const missing = intents.flatMap((value) => ids(intent(value)).filter(([type, id]) => !has(type, id)));
      if (prompt.fake.retry === undefined) expect(missing).toEqual([]);
      else {
        expect(missing).toEqual([["hop", "mosiac"]]);
        expect(ids(intent(prompt.fake.retry)).every(([type, id]) => has(type, id))).toBe(true);
      }
    },
  );
});
