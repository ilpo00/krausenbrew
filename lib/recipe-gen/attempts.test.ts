import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { PRESET, PRESET_NAME } from "../equipment/preset";
import { runAttempts } from "./attempts";
import { defaultDryHopGPerL } from "./dry-hop";
import { FIXTURES, MISSPELT_MALT, STOUT } from "./fixtures";
import { createGenerateHandler } from "./handler";
import { FakeModel, ModelTimeoutError, type RecipeModel } from "./model";
import { styleFamily } from "./selections";

const OWN = { ingredients: [], styles: [] };
const usage = { inputTokens: 900, outputTokens: 400, costUsd: 0.006 };

const run = (model: RecipeModel, prompt: string, dryHopGPerL = 1) =>
  runAttempts({ model, prompt, references: {}, equipment: PRESET, own: OWN, dryHopGPerL });

function fakeClient(inserts: Record<string, unknown>[]) {
  return {
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) },
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === "complete_generation") inserts.push(args);
      return { data: name === "reserve_generation" ? "slot-1" : true, error: null };
    },
    from(table: string) {
      const result: unknown =
        table === "equipment_profile"
          ? { data: [{ id: "eq-1", name: PRESET_NAME, version: 1, body: PRESET }], error: null }
          : { data: [], error: null };
      const chain: Record<string, unknown> = {
        select: () => chain,
        is: () => chain,
        order: () => chain,
        limit: () => chain,
        eq: () => chain,
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
      };
      return chain;
    },
  } as unknown as SupabaseClient;
}

async function postTo(model: RecipeModel, prompt: string) {
  const inserts: Record<string, unknown>[] = [];
  const handler = createGenerateHandler({
    createClient: async () => fakeClient(inserts),
    selectModel: () => ({ status: "ready", provider: "fake", model }),
  });
  const res = await handler(
    new Request("http://localhost:3000/api/recipes/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt }),
    }),
  );
  return { res, inserts };
}

describe("runAttempts", () => {
  it("makes one call and no retry when the first draft has no retry-kind findings", async () => {
    const model = new FakeModel(FIXTURES);
    const generate = vi.spyOn(model, "generate");
    const { attempts, usage: used } = await run(model, "a dry stout");
    expect(generate).toHaveBeenCalledTimes(1);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toMatchObject({ intent: STOUT, assembly: { findings: [] } });
    expect(used).toEqual([null]);
  });

  it("retries exactly once with the first draft's findings after an unresolved finding", async () => {
    const model = new FakeModel(FIXTURES);
    const generate = vi.spyOn(model, "generate");
    const { attempts } = await run(model, "a stout with a misspelt malt");
    expect(attempts).toHaveLength(2);
    const first = attempts[0];
    if (!("assembly" in first)) throw new Error("expected a draft");
    expect(first.assembly.findings).toContainEqual(expect.objectContaining({ kind: "unresolved", id: "roast-barley" }));
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[0][0]).toEqual({ prompt: "a stout with a misspelt malt", references: {} });
    expect(generate.mock.calls[1][0]).toEqual({ prompt: "a stout with a misspelt malt", references: {}, findings: first.assembly.findings });
    expect(attempts[1]).toMatchObject({ intent: MISSPELT_MALT });
  });

  it("returns problems with no retry for an invalid intent", async () => {
    const model = new FakeModel({ bad: { ...STOUT, massKg: 5 } });
    const generate = vi.spyOn(model, "generate");
    const { attempts } = await run(model, "bad");
    expect(generate).toHaveBeenCalledTimes(1);
    expect(attempts).toEqual([{ problems: expect.arrayContaining([expect.objectContaining({ path: "massKg" })]) }]);
  });

  it("returns model_failed when the model throws", async () => {
    const { attempts, usage: used } = await run(new FakeModel({}), "unknown");
    expect(attempts).toEqual([{ error: "model_failed" }]);
    expect(used).toEqual([null]);
  });

  it("returns model_timeout with no retry when the first call times out", async () => {
    const generate = vi.fn(async () => {
      throw new ModelTimeoutError();
    });
    const { attempts, usage: used } = await run({ generate }, "a stout");
    expect(attempts).toEqual([{ error: "model_timeout" }]);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(used).toEqual([null]);
  });

  it("returns model_failed for a plain Error", async () => {
    const { attempts } = await run({ generate: async () => Promise.reject(new Error("boom")) }, "a stout");
    expect(attempts).toEqual([{ error: "model_failed" }]);
  });

  it("ends on model_timeout when the retry call times out", async () => {
    let calls = 0;
    const model: RecipeModel = {
      generate: async () => {
        if (calls++ === 0) return structuredClone(MISSPELT_MALT);
        throw new ModelTimeoutError();
      },
    };
    const { attempts } = await run(model, "a stout with a misspelt malt");
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual({ error: "model_timeout" });
  });

  it("unwraps a ModelReply and reports its usage per call", async () => {
    const model: RecipeModel = { generate: async () => ({ output: structuredClone(MISSPELT_MALT), usage }) };
    const { attempts, usage: used } = await run(model, "a stout with a misspelt malt");
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toMatchObject({ intent: MISSPELT_MALT });
    expect(used).toEqual([usage, usage]);
  });

  it("keeps the model's intent and assembles with the boil override", async () => {
    const { attempts } = await runAttempts({
      model: new FakeModel(FIXTURES),
      prompt: "a dry stout",
      references: {},
      equipment: PRESET,
      own: OWN,
      dryHopGPerL: 1,
      boilTimeMin: 30,
    });
    expect(attempts[0]).toMatchObject({ intent: STOUT, assembly: { body: { boilTimeMin: 30 } } });
  });
});

describe("handler parity with runAttempts", () => {
  it.each(Object.keys(FIXTURES))("gives the same draft and row as runAttempts for %s", async (prompt) => {
    const { attempts } = await run(new FakeModel(FIXTURES), prompt, defaultDryHopGPerL(styleFamily(prompt).dryHopFamily)!);
    const last = attempts[attempts.length - 1];
    if (!("assembly" in last)) throw new Error("expected a draft");
    const { res, inserts } = await postTo(new FakeModel(FIXTURES), prompt);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect({ body: json.body, numbers: json.numbers, findings: json.findings, retryCount: json.retryCount }).toEqual(
      JSON.parse(JSON.stringify({ ...last.assembly, retryCount: attempts.length - 1 })),
    );
    expect(inserts).toHaveLength(1);
    expect(inserts[0].p_validation).toEqual(attempts.map((item) => ("assembly" in item ? { findings: item.assembly.findings } : item)));
    expect(inserts[0].p_retry_count).toBe(attempts.length - 1);
  });

  it("returns the same draft for a ModelReply and records its tokens and cost", async () => {
    const { res, inserts } = await postTo({ generate: async () => ({ output: structuredClone(STOUT), usage }) }, "a dry stout");
    const plain = await postTo(new FakeModel(FIXTURES), "a dry stout");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(await plain.res.json());
    expect(inserts[0]).toMatchObject({ p_intent: STOUT, p_input_tokens: 900, p_output_tokens: 400, p_cost_usd: 0.006, p_validation: [{ findings: [] }] });
  });
});
