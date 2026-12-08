import { describe, expect, it } from "vitest";
import { FIXTURES, LIGHT_LAGER, STOUT } from "./fixtures";
import { FakeModel, unwrapReply } from "./model";

describe("FakeModel", () => {
  it("resolves to the fixture for a known prompt", async () => {
    await expect(new FakeModel(FIXTURES).generate({ prompt: "a dry stout" })).resolves.toEqual(STOUT);
  });

  it("resolves to the light lager for its 30-minute-boil prompt", async () => {
    await expect(new FakeModel(FIXTURES).generate({ prompt: "a light lager with a 30-minute boil" })).resolves.toEqual(LIGHT_LAGER);
  });

  it("returns a copy, so mutating a result does not change the next call", async () => {
    const model = new FakeModel(FIXTURES);
    const first = (await model.generate({ prompt: "a dry stout" })) as typeof STOUT;
    first.name = "Changed";
    first.fermentables[0].sharePercent = 1;
    await expect(model.generate({ prompt: "a dry stout" })).resolves.toEqual(STOUT);
    expect(STOUT.name).toBe("Dry stout");
  });

  it("rejects an unknown prompt", async () => {
    const model = new FakeModel(FIXTURES);
    await expect(model.generate({ prompt: "a lager" })).rejects.toThrow("a lager");
    await expect(model.generate({ prompt: "toString" })).rejects.toThrow("toString");
  });
});

describe("unwrapReply", () => {
  const usage = { inputTokens: 1200, outputTokens: 800, costUsd: 0.012 };

  it("returns the output and usage of a well-formed reply", () => {
    expect(unwrapReply({ output: STOUT, usage })).toEqual({ output: STOUT, usage });
  });

  it("accepts zero usage", () => {
    const zero = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
    expect(unwrapReply({ output: STOUT, usage: zero })).toEqual({ output: STOUT, usage: zero });
  });

  it.each([
    ["a bare intent", STOUT],
    ["a reply with an extra key", { output: STOUT, usage, model: "x" }],
    ["a reply without usage", { output: STOUT }],
    ["a usage with an extra key", { output: STOUT, usage: { ...usage, cachedTokens: 1 } }],
    ["a usage missing a key", { output: STOUT, usage: { inputTokens: 1, outputTokens: 1 } }],
    ["a negative usage number", { output: STOUT, usage: { ...usage, costUsd: -0.01 } }],
    ["an infinite usage number", { output: STOUT, usage: { ...usage, inputTokens: Infinity } }],
    ["a NaN usage number", { output: STOUT, usage: { ...usage, outputTokens: NaN } }],
    ["a string usage number", { output: STOUT, usage: { ...usage, outputTokens: "5" } }],
    ["null", null],
    ["an array", [STOUT, usage]],
  ])("treats %s as output with no usage", (_case, value) => {
    expect(unwrapReply(value)).toEqual({ output: value, usage: null });
  });
});
