import { describe, expect, it } from "vitest";
import { STOUT } from "../fixtures";
import type { RecipeIntent } from "../intent";
import { createEvalFake } from "./fake";
import { EVAL_PROMPTS } from "./prompts";

const retried = EVAL_PROMPTS.find((prompt) => prompt.fake.retry !== undefined)!;

describe("createEvalFake", () => {
  it("returns first without findings and retry with findings", async () => {
    const model = createEvalFake();
    await expect(model.generate({ prompt: retried.prompt, references: {} })).resolves.toEqual(retried.fake.first);
    await expect(model.generate({ prompt: retried.prompt, references: {}, findings: [{ kind: "not-computed" }] })).resolves.toEqual(
      retried.fake.retry,
    );
  });

  it("returns first on a retry when the prompt has no retry intent", async () => {
    const model = createEvalFake([{ id: "stout", prompt: "stout", expect: { outcome: "draft", clone: false }, fake: { first: STOUT } }]);
    await expect(model.generate({ prompt: "stout", references: {}, findings: [{ kind: "not-computed" }] })).resolves.toEqual(STOUT);
  });

  it("returns a fresh copy on each call", async () => {
    const model = createEvalFake();
    const prompt = EVAL_PROMPTS[0];
    const first = (await model.generate({ prompt: prompt.prompt, references: {} })) as RecipeIntent;
    first.name = "Changed";
    first.fermentables[0].sharePercent = 1;
    await expect(model.generate({ prompt: prompt.prompt, references: {} })).resolves.toEqual(prompt.fake.first);
    expect((prompt.fake.first as RecipeIntent).name).not.toBe("Changed");
  });

  it("rejects an unknown prompt", async () => {
    await expect(createEvalFake().generate({ prompt: "a lager", references: {} })).rejects.toThrow("a lager");
  });
});
