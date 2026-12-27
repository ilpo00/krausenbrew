import type { SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRESET, PRESET_NAME } from "../equipment/preset";
import { newRecipeBody } from "../recipe/body";
import { BASIC_IPA, FIXTURES, IPA, MISSPELT_MALT, STOUT } from "./fixtures";
import { DeepSeekModel } from "./deepseek";
import { createGenerateHandler } from "./handler";
import { FakeModel } from "./model";
import type { ModelSelection } from "./provider";
import { CHOICE_SENTENCES } from "./selections";

const RECIPE_ID = "0b6f9a52-3c1e-4d7a-9e2b-5f8c1d4a7e60";
const OTHER_ID = "7d2c4e18-9a3b-4f6e-8c1d-2b5a7e9f0c31";
const HOUSE = newRecipeBody("House stout");

type Result = { data?: unknown; error: unknown };

type Fake = {
  user: object | null;
  reserve: Result;
  complete: Result;
  equipment: Result;
  library: Result;
  recipes: Record<string, unknown>;
  reserved: Record<string, unknown>[];
  completed: Record<string, unknown>[];
  released: unknown[];
  tables: string[];
};

const SLOT = "5c1f0e7a-2d4b-4a86-b3c9-7e1a9d6f2b48";

let fake: Fake;
let model: FakeModel;
let generate: ReturnType<typeof vi.spyOn>;
let selection: ModelSelection;

function fakeClient() {
  return {
    auth: { getUser: async () => ({ data: { user: fake.user }, error: null }) },
    rpc(name: string, args: Record<string, unknown>) {
      if (name === "reserve_generation") fake.reserved.push(args);
      if (name === "complete_generation") fake.completed.push(args);
      if (name === "release_generation") fake.released.push(args.p_id);
      const results: Record<string, Result> = {
        reserve_generation: fake.reserve,
        complete_generation: fake.complete,
        release_generation: { data: true, error: null },
      };
      return Promise.resolve(results[name]);
    },
    from(table: string) {
      fake.tables.push(table);
      const tables: Record<string, Result> = { equipment_profile: fake.equipment, style: fake.library };
      const result: Result = tables[table] ?? { data: [], error: null };
      let id = "";
      const chain: Record<string, unknown> = {
        select: () => chain,
        is: () => chain,
        order: () => chain,
        limit: () => chain,
        eq: (_column: string, value: string) => ((id = value), chain),
        insert: () => chain,
        maybeSingle: () =>
          Promise.resolve({ data: Object.hasOwn(fake.recipes, id) ? { version: 1, body: fake.recipes[id] } : null, error: null }),
        then: (resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown) => Promise.resolve(result).then(resolve, reject),
      };
      return chain;
    },
  } as unknown as SupabaseClient;
}

const handler = () =>
  createGenerateHandler({ createClient: async () => fakeClient(), selectModel: () => selection });

const post = (body: unknown, contentType = "application/json") =>
  handler()(
    new Request("http://localhost:3000/api/recipes/generate", {
      method: "POST",
      headers: { "content-type": contentType },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const useModel = (fixtures: Record<string, unknown>) => {
  model = new FakeModel(fixtures);
  generate = vi.spyOn(model, "generate");
  selection = { status: "ready", provider: "fake", model };
};

const expectNothingSpent = () => {
  expect(generate).not.toHaveBeenCalled();
  expect(fake.completed).toEqual([]);
};

beforeEach(() => {
  fake = {
    user: { id: "user-1" },
    reserve: { data: SLOT, error: null },
    complete: { data: true, error: null },
    equipment: { data: [{ id: "eq-1", name: PRESET_NAME, version: 1, body: PRESET }], error: null },
    library: { data: [], error: null },
    recipes: { [RECIPE_ID]: HOUSE },
    reserved: [],
    completed: [],
    released: [],
    tables: [],
  };
  useModel(FIXTURES);
});

describe("POST /api/recipes/generate handler", () => {
  it("returns the engine's draft for a dry stout and records one row", async () => {
    const res = await post({ prompt: "  a dry stout ", dryHopGPerL: 1 });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.body.fermentables).toHaveLength(3);
    expect(Math.abs(json.numbers.og - 1.045)).toBeLessThanOrEqual(0.003);
    expect(json.findings).toEqual([]);
    expect(json.clone).toBe(false);
    expect(json.retryCount).toBe(0);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith({ prompt: "a dry stout", references: {} });
    expect(fake.reserved).toEqual([{ p_prompt: "a dry stout", p_reference_inputs: {} }]);
    expect(fake.completed).toEqual([
      {
        p_id: SLOT,
        p_model: "fake",
        p_provider: "fake",
        p_input_tokens: 0,
        p_output_tokens: 0,
        p_cost_usd: 0,
        p_intent: STOUT,
        p_validation: [{ findings: [] }],
        p_retry_count: 0,
      },
    ]);
    expect(fake.released).toEqual([]);
  });

  it("sends loaded own recipes to the model and stores the references as sent", async () => {
    const references = { text: "See https://example.com/stout", recipeIds: [RECIPE_ID], ingredients: [{ id: "citra", maxG: 50 }] };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1, references });
    expect(res.status).toBe(200);
    expect(generate).toHaveBeenCalledWith({
      prompt: "a dry stout",
      references: { text: references.text, ingredients: references.ingredients, recipes: [{ id: RECIPE_ID, body: HOUSE }] },
    });
    expect(fake.reserved[0].p_reference_inputs).toEqual(references);
  });

  it("retries once with the findings for an unresolved malt and returns the second draft as it is", async () => {
    const res = await post({ prompt: "a stout with a misspelt malt", dryHopGPerL: 1 });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(generate).toHaveBeenCalledTimes(2);
    const firstFindings = (fake.completed[0].p_validation as { findings: { kind: string }[] }[])[0].findings;
    expect(firstFindings.some((finding) => finding.kind === "unresolved")).toBe(true);
    expect(generate.mock.calls[1][0]).toEqual({ prompt: "a stout with a misspelt malt", references: {}, findings: firstFindings });
    expect(json.retryCount).toBe(1);
    expect(json.findings).toContainEqual(expect.objectContaining({ kind: "unresolved", id: "roast-barley" }));
    expect(fake.completed).toHaveLength(1);
    expect(fake.completed[0].p_retry_count).toBe(1);
    expect(fake.completed[0].p_validation).toHaveLength(2);
  });

  it("records the summed usage of both calls of a retry", async () => {
    const replies = [
      { output: structuredClone(MISSPELT_MALT), usage: { inputTokens: 900, outputTokens: 400, costUsd: 0.006 } },
      { output: structuredClone(STOUT), usage: { inputTokens: 1200, outputTokens: 450, costUsd: 0.0071 } },
    ];
    selection = { status: "ready", provider: "deepseek", model: { generate: async () => replies.shift() } };
    const res = await post({ prompt: "a stout with a misspelt malt", dryHopGPerL: 1 });
    expect(res.status).toBe(200);
    expect(fake.completed).toHaveLength(1);
    expect(fake.completed[0]).toMatchObject({ p_input_tokens: 2100, p_output_tokens: 850, p_retry_count: 1, p_intent: STOUT });
    expect(fake.completed[0].p_cost_usd).toBeCloseTo(0.0131, 10);
  });

  it("records zero tokens and cost for a model that reports no usage", async () => {
    selection = { status: "ready", provider: "deepseek", model: { generate: async () => structuredClone(STOUT) } };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(200);
    expect(fake.completed[0]).toMatchObject({ p_input_tokens: 0, p_output_tokens: 0, p_cost_usd: 0 });
  });

  it("records only the first call's usage when the retry call throws", async () => {
    const replies: (() => unknown)[] = [
      () => ({ output: structuredClone(MISSPELT_MALT), usage: { inputTokens: 900, outputTokens: 400, costUsd: 0.006 } }),
      () => {
        throw new Error("upstream down");
      },
    ];
    selection = { status: "ready", provider: "deepseek", model: { generate: async () => replies.shift()!() } };
    const res = await post({ prompt: "a stout with a misspelt malt", dryHopGPerL: 1 });
    expect(res.status).toBe(502);
    expect(fake.completed).toHaveLength(1);
    expect(fake.completed[0]).toMatchObject({ p_input_tokens: 900, p_output_tokens: 400, p_cost_usd: 0.006, p_retry_count: 1 });
  });

  it("retries once on an EBC target miss and returns the miss uncorrected", async () => {
    const res = await post({ prompt: "a stout as pale as water", dryHopGPerL: 1 });
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(generate).toHaveBeenCalledTimes(2);
    expect(json.retryCount).toBe(1);
    const miss = json.findings.find((finding: { kind: string; target?: string }) => finding.kind === "target-miss" && finding.target === "ebc");
    expect(miss).toMatchObject({ aimed: 3 });
    expect(json.numbers.ebc).toBe(miss.computed);
    expect(json.numbers.ebc).toBeGreaterThan(7);
  });

  it("answers not_configured without reserving, calling the model or completing", async () => {
    selection = { status: "not_configured", reason: "provider_unset" };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured", reason: "provider_unset" });
    expect(fake.reserved).toEqual([]);
    expectNothingSpent();
  });

  it("answers 401 when getUser has no user", async () => {
    fake.user = null;
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthenticated" });
    expect(fake.reserved).toEqual([]);
    expectNothingSpent();
  });

  it("answers 401 when there is no Supabase client", async () => {
    const res = await createGenerateHandler({ createClient: async () => null, selectModel: () => selection })(
      new Request("http://localhost:3000/api/recipes/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: "a dry stout", dryHopGPerL: 1 }),
      }),
    );
    expect(res.status).toBe(401);
    expectNothingSpent();
  });

  it("answers 429 daily_limit without loading the profile or calling the model when no slot is reserved", async () => {
    fake.reserve = { data: null, error: null };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "daily_limit" });
    expect(fake.tables).toEqual([]);
    expect(fake.released).toEqual([]);
    expectNothingSpent();
  });

  it("answers 503 global_limit without loading the profile, calling the model or touching the row when the month is at its limit", async () => {
    fake.reserve = { data: null, error: { message: "global_limit" } };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "global_limit" });
    expect(fake.tables).toEqual([]);
    expect(fake.released).toEqual([]);
    expectNothingSpent();
  });

  it("answers 500 limit_unavailable when the reservation fails", async () => {
    fake.reserve = { data: null, error: { message: "down" } };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "limit_unavailable" });
    expect(fake.released).toEqual([]);
    expectNothingSpent();
  });

  it.each([
    ["a 1,001-character prompt", { prompt: "p".repeat(1001), dryHopGPerL: 1 }],
    ["a whitespace-only prompt", { prompt: "   ", dryHopGPerL: 1 }],
    ["a 4,001-character references.text", { prompt: "a dry stout", dryHopGPerL: 1, references: { text: "x".repeat(4001) } }],
    ["a non-UUID recipe id", { prompt: "a dry stout", dryHopGPerL: 1, references: { recipeIds: ["recipe-1"] } }],
    ["dryHopGPerL of 0.4", { prompt: "a dry stout", dryHopGPerL: 0.4 }],
    ["dryHopGPerL of 21", { prompt: "a dry stout", dryHopGPerL: 21 }],
    ["an unknown key", { prompt: "a dry stout", dryHopGPerL: 1, model: "x" }],
    ["a non-JSON body", "{ not json"],
  ])("answers 400 invalid_request for %s", async (_case, body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("invalid_request");
    expect(json.problems.length).toBeGreaterThan(0);
    expect(fake.reserved).toEqual([]);
    expectNothingSpent();
  });

  it("answers 400 invalid_request for a non-JSON content type", async () => {
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 }, "text/plain");
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("invalid_request");
    expectNothingSpent();
  });

  it("accepts a JSON content type with a charset", async () => {
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 }, "application/json; charset=utf-8");
    expect(res.status).toBe(200);
  });

  it("answers 400 unknown_recipe for a referenced recipe that does not load", async () => {
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1, references: { recipeIds: [RECIPE_ID, OTHER_ID] } });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "unknown_recipe", id: OTHER_ID });
    expect(fake.released).toEqual([SLOT]);
    expectNothingSpent();
  });

  it("answers 500 load_failed when the equipment does not load", async () => {
    fake.equipment = { data: null, error: { message: "down" } };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "load_failed" });
    expect(fake.released).toEqual([SLOT]);
    expectNothingSpent();
  });

  it("answers 502 model_failed without the thrown message and records the failure", async () => {
    const res = await post({ prompt: "a lager", dryHopGPerL: 1 });
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "model_failed" });
    expect(text).not.toContain("No fixture");
    expect(fake.completed).toHaveLength(1);
    expect(fake.completed[0]).toMatchObject({ p_intent: null, p_validation: [{ error: "model_failed" }], p_retry_count: 0 });
    expect(fake.reserved[0].p_prompt).toBe("a lager");
  });

  it("returns a draft from a DeepSeekModel whose stubbed fetch replies with a fixture intent", async () => {
    const fetcher = async () => Response.json({ choices: [{ message: { content: JSON.stringify(STOUT) } }] });
    selection = { status: "ready", provider: "deepseek", model: new DeepSeekModel({ apiKey: "sk-test-key", fetch: fetcher }) };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.body.fermentables).toHaveLength(3);
    expect(json.numbers).not.toBeNull();
    expect(fake.completed[0]).toMatchObject({ p_provider: "deepseek", p_intent: STOUT });
  });

  it("answers 502 model_timeout with no draft and records it", async () => {
    const fetcher = async () => {
      throw new DOMException("timed out", "TimeoutError");
    };
    selection = { status: "ready", provider: "deepseek", model: new DeepSeekModel({ apiKey: "sk-test-key", fetch: fetcher }) };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "model_timeout" });
    expect(text).not.toContain("sk-test-key");
    expect(fake.completed[0]).toMatchObject({ p_intent: null, p_validation: [{ error: "model_timeout" }] });
  });

  it("answers 502 model_failed without the key when DeepSeek answers 500", async () => {
    const fetcher = async () => new Response("sk-test-key upstream failure", { status: 500 });
    selection = { status: "ready", provider: "deepseek", model: new DeepSeekModel({ apiKey: "sk-test-key", fetch: fetcher }) };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: "model_failed" });
    expect(text).not.toContain("sk-test-key");
    expect(fake.completed[0]).toMatchObject({ p_provider: "deepseek", p_validation: [{ error: "model_failed" }] });
  });

  it("answers 502 invalid_intent with problems, no retry and a row with a null intent", async () => {
    useModel({ "an amount-giving model": { ...STOUT, massKg: 5 } });
    const res = await post({ prompt: "an amount-giving model", dryHopGPerL: 1 });
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toBe("invalid_intent");
    expect(json.problems).toContainEqual(expect.objectContaining({ path: "massKg" }));
    expect(generate).toHaveBeenCalledTimes(1);
    expect(fake.completed).toHaveLength(1);
    expect(fake.completed[0]).toMatchObject({ p_intent: null, p_retry_count: 0, p_validation: [{ problems: json.problems }] });
  });

  it("answers 500 load_failed and releases the slot once when the library does not load", async () => {
    fake.library = { data: null, error: { message: "down" } };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "load_failed" });
    expect(fake.released).toEqual([SLOT]);
    expectNothingSpent();
  });

  it("answers 500 record_failed with no draft when the completion errors, and does not release the slot", async () => {
    fake.complete = { data: null, error: { message: "denied" } };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "record_failed" });
    expect(fake.released).toEqual([]);
  });

  it("answers 500 record_failed when the completion finds no pending row", async () => {
    fake.complete = { data: false, error: null };
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "record_failed" });
    expect(fake.released).toEqual([]);
  });

  it("completes the reserved row once and never releases it for a draft, a model_failed and a model_timeout", async () => {
    const timeout = async () => {
      throw new DOMException("timed out", "TimeoutError");
    };
    const cases: [string, ModelSelection][] = [
      ["a dry stout", selection],
      ["a lager", selection],
      ["a dry stout", { status: "ready", provider: "deepseek", model: new DeepSeekModel({ apiKey: "sk-test-key", fetch: timeout }) }],
    ];
    for (const [prompt, chosen] of cases) {
      fake.completed = [];
      selection = chosen;
      await post({ prompt, dryHopGPerL: 1 });
      expect(fake.completed).toHaveLength(1);
      expect(fake.completed[0].p_id).toBe(SLOT);
    }
    expect(fake.released).toEqual([]);
  });

  it("applies the brewer's 30-min boil to the body and lowers the 60-min boil hop, keeping the model's intent in the row", async () => {
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1, boilTimeMin: 30 });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.body.boilTimeMin).toBe(30);
    expect(json.body.hops).toHaveLength(1);
    expect(json.body.hops[0]).toMatchObject({ use: "boil", timeMin: 30 });
    expect(fake.completed[0].p_intent).toEqual(STOUT);
    expect((fake.completed[0].p_intent as { boilTimeMin: number }).boilTimeMin).toBe(60);
  });

  it("solves the IBU with the lowered hop time, so the 30-min boil still lands within 3 IBU of the target", async () => {
    const json = await (await post({ prompt: "a dry stout", dryHopGPerL: 1, boilTimeMin: 30 })).json();
    expect(json.findings).toEqual([]);
    expect(Math.abs(json.numbers.ibu - STOUT.targets.ibu)).toBeLessThanOrEqual(3);
    const full = await (await post({ prompt: "a dry stout", dryHopGPerL: 1 })).json();
    expect(json.body.hops[0].massG).toBeGreaterThan(full.body.hops[0].massG);
  });

  it("keeps the model's 60-min boil without boilTimeMin", async () => {
    const json = await (await post({ prompt: "a dry stout", dryHopGPerL: 1 })).json();
    expect(json.body.boilTimeMin).toBe(60);
    expect(json.body.hops[0]).toMatchObject({ use: "boil", timeMin: 60 });
  });

  it("removes figure sentences from the rationale, keeps the engine's numbers and stores the model's text", async () => {
    const stated = {
      ...STOUT,
      rationale: "Roasted barley gives the roast. It lands near 4.2% ABV. Target OG of 1.042, mid-30s IBU. Flaked barley gives body. Mash at 66 C.",
    };
    const clean = await (await post({ prompt: "a dry stout", dryHopGPerL: 1 })).json();
    useModel({ "a dry stout": stated });
    const res = await post({ prompt: "a dry stout", dryHopGPerL: 1 });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.rationale).toBe("Roasted barley gives the roast. Flaked barley gives body.");
    const engine = ({ body, numbers, targets }: typeof json) => ({
      body: { ...body, fermentables: body.fermentables.map(withoutId), hops: body.hops.map(withoutId) },
      numbers,
      targets,
    });
    const withoutId = (line: Record<string, unknown>) => ({ ...line, id: undefined });
    expect(engine(json)).toEqual(engine(clean));
    expect(fake.completed[1].p_intent).toEqual(stated);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a first draft", IPA, 0],
    ["a retried draft", { ...IPA, yeast: "clean-american-ale-dyr" }, 1],
  ])("returns no dry-hop line with dry hop out on %s, and stores the model's own line", async (_case, intent, retryCount) => {
    const uses = (json: { body: { hops: { use: string }[] } }) => json.body.hops.map((hop) => hop.use);
    useModel({ "an IPA": intent });
    const out = await (await post({ prompt: "an IPA", dryHopGPerL: 4, selections: { dryHop: "out" } })).json();
    expect(out.retryCount).toBe(retryCount);
    expect(uses(out)).toEqual(["boil", "boil", "hopStand"]);
    expect(fake.completed[0].p_intent).toEqual(intent);
    const kept = await (await post({ prompt: "an IPA", dryHopGPerL: 4, selections: { dryHop: "in" } })).json();
    expect(uses(kept)).toContain("dryHop");
  });

  it("sends the fixed choice sentences without digits on the first call and the retry, and no key without selections", async () => {
    const selections = { dryHop: "in", strength: "stronger", bitterness: "firmer" };
    await post({ prompt: "a stout with a misspelt malt", dryHopGPerL: 1, selections });
    expect(generate).toHaveBeenCalledTimes(2);
    const [first, retry] = generate.mock.calls.map((call: unknown[]) => (call[0] as { choices: string[] }).choices);
    expect(first).toEqual([CHOICE_SENTENCES.dryHop.in, CHOICE_SENTENCES.strength.stronger, CHOICE_SENTENCES.bitterness.firmer]);
    expect(retry).toEqual(first);
    for (const sentence of Object.values(CHOICE_SENTENCES).flatMap((item) => Object.values(item))) expect(sentence).not.toMatch(/\d/);
    for (const extra of [{}, { selections: {} }]) {
      await post({ prompt: "a dry stout", dryHopGPerL: 1, ...extra });
      expect(generate.mock.lastCall![0]).not.toHaveProperty("choices");
    }
  });

  it("shortens the description and rationale, without figures, and stores the full text", async () => {
    const intent = {
      ...BASIC_IPA,
      description: `It lands near 6% ABV. ${BASIC_IPA.description}`,
      rationale: `Mash at 66 C. ${BASIC_IPA.rationale}`,
    };
    useModel({ "a basic IPA": intent });
    const json = await (await post({ prompt: "a basic IPA", dryHopGPerL: 4 })).json();
    expect(json.description).toBe(
      "A classic American IPA with a bright citrus aroma. The malt stays in the background. The finish is dry and pleasantly bitter.",
    );
    expect(json.rationale.length).toBeLessThanOrEqual(400);
    expect(json.rationale).toMatch(/^Pale malt gives a clean base.*grapefruit and flowers\.$/);
    expect(fake.completed[0].p_intent).toEqual(intent);
  });

  it("answers with the intent's rationale, targets and a null cloneOf for the stout", async () => {
    const json = await (await post({ prompt: "a dry stout", dryHopGPerL: 1 })).json();
    expect(json).toMatchObject({ rationale: STOUT.rationale, targets: STOUT.targets, cloneOf: null });
  });

  it("answers with the intent's clone_of as cloneOf", async () => {
    useModel({ "an Irish stout": { ...STOUT, clone_of: "Guinness Draught" } });
    const json = await (await post({ prompt: "an Irish stout", dryHopGPerL: 1 })).json();
    expect(json).toMatchObject({ rationale: STOUT.rationale, targets: STOUT.targets, cloneOf: "Guinness Draught" });
  });

  it("flags a clone when the intent sets clone_of", async () => {
    useModel({ "an Irish stout": { ...STOUT, clone_of: "Guinness Draught" } });
    const json = await (await post({ prompt: "an Irish stout", dryHopGPerL: 1 })).json();
    expect(json.clone).toBe(true);
  });

  it.each([
    ["a Guinness clone", true],
    ["a copycat stout", true],
    ["a stout that tastes like coffee", true],
    ["a stout like Guinness", true],
    ["a beer I like", false],
  ])("flags clone for the prompt %s as %s", async (prompt, clone) => {
    useModel({ [prompt]: STOUT });
    const json = await (await post({ prompt, dryHopGPerL: 1 })).json();
    expect(json.clone).toBe(clone);
  });
});
