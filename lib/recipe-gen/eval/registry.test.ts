import { describe, expect, it, vi } from "vitest";
import { main } from "./main";
import { EVAL_MODELS, parseEvalArgs } from "./registry";

describe("parseEvalArgs", () => {
  it("accepts --model fake", () => {
    expect(parseEvalArgs(["--model", "fake"])).toEqual({ ok: true, id: "fake" });
  });

  it.each([[[]], [["--model"]], [["--other", "fake"]]])("names a missing --model and lists fake for %j", (argv) => {
    const parsed = parseEvalArgs(argv);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.message).toMatch(/Missing --model.*fake/);
  });

  it("names an unknown id and lists fake", () => {
    const parsed = parseEvalArgs(["--model", "gpt"]);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.message).toMatch(/Unknown model "gpt".*fake/);
  });

  it("registers only fake, with a fixed clock", () => {
    expect(Object.keys(EVAL_MODELS)).toEqual(["fake"]);
    expect(EVAL_MODELS.fake.fixedClock).toBe(true);
  });
});

describe("main", () => {
  it("returns non-zero, logs the known ids and writes nothing for an unknown id", async () => {
    const write = vi.fn();
    const log = vi.fn();
    expect(await main(["--model", "gpt"], { write, log })).not.toBe(0);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("fake"));
    expect(write).not.toHaveBeenCalled();
  });

  it("returns 0 and writes the fake report once", async () => {
    const write = vi.fn();
    expect(await main(["--model", "fake"], { write, log: vi.fn() })).toBe(0);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith("docs/v2/recipe-creator/eval/fake.md", expect.stringContaining("# Recipe evaluation: fake"));
  });
});
