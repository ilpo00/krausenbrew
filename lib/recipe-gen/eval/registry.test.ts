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

  it("registers fake with a fixed clock and deepseek-flash needing its key", () => {
    expect(Object.keys(EVAL_MODELS)).toEqual(["fake", "deepseek-flash"]);
    expect(EVAL_MODELS.fake.fixedClock).toBe(true);
    expect(EVAL_MODELS["deepseek-flash"].fixedClock).toBe(false);
    expect(EVAL_MODELS["deepseek-flash"].requiredEnv).toEqual(["DEEPSEEK_API_KEY"]);
  });

  it("accepts --model deepseek-flash", () => {
    expect(parseEvalArgs(["--model", "deepseek-flash"])).toEqual({ ok: true, id: "deepseek-flash" });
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

  it("returns 1 and names DEEPSEEK_API_KEY without writing when the key is unset", async () => {
    const write = vi.fn();
    const log = vi.fn();
    expect(await main(["--model", "deepseek-flash"], { write, log }, () => 0, {})).toBe(1);
    expect(log).toHaveBeenCalledWith("Set DEEPSEEK_API_KEY to run deepseek-flash.");
    expect(write).not.toHaveBeenCalled();
  });

  it("returns 0 and writes the fake report once", async () => {
    const write = vi.fn();
    expect(await main(["--model", "fake"], { write, log: vi.fn() })).toBe(0);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith("docs/v2/recipe-creator/eval/fake.md", expect.stringContaining("# Recipe evaluation: fake"));
  });
});
