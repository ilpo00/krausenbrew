import type { SupabaseClient } from "@supabase/supabase-js";
import { loadOrCreateProfile } from "../equipment/repository";
import { listOwn } from "../library/repository";
import { loadRecipe } from "../recipe/repository";
import { createClient as createServerClient } from "../supabase/server";
import { runAttempts } from "./attempts";
import { defaultDryHopGPerL } from "./dry-hop";
import type { GenerateReferences, ModelUsage } from "./model";
import { selectFromEnv, type ModelSelection } from "./provider";
import { DESCRIPTION_LIMIT, RATIONALE_LIMIT, removeFigures, shorten } from "./rationale";
import { isCloneRequest, parseGenerateRequest } from "./request";
import { choiceSentences, styleFamily } from "./selections";

export type GenerateDeps = {
  createClient?: () => Promise<SupabaseClient | null>;
  selectModel?: () => ModelSelection;
};

const fail = (status: number, error: string, details: Record<string, unknown> = {}) => Response.json({ error, ...details }, { status });

async function readJson(request: Request): Promise<{ ok: true; json: unknown } | { ok: false }> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return { ok: false };
  try {
    return { ok: true, json: await request.json() };
  } catch {
    return { ok: false };
  }
}

export function createGenerateHandler({
  createClient = createServerClient,
  selectModel = () => selectFromEnv(process.env),
}: GenerateDeps = {}) {
  return async (request: Request): Promise<Response> => {
    const supabase = await createClient();
    const user = supabase ? (await supabase.auth.getUser()).data.user : null;
    if (!supabase || !user) return fail(401, "unauthenticated");

    const read = await readJson(request);
    if (!read.ok) return fail(400, "invalid_request", { problems: [{ path: "", message: "Must be a JSON body." }] });
    const parsed = parseGenerateRequest(read.json);
    if (!parsed.ok) return fail(400, "invalid_request", { problems: parsed.problems });
    const { prompt, boilTimeMin, selections = {}, references } = parsed.request;

    const selection = selectModel();
    if (selection.status !== "ready") return fail(503, "not_configured", { reason: selection.reason });

    const reserved = await supabase.rpc("reserve_generation", { p_prompt: prompt, p_reference_inputs: references });
    if (reserved.error?.message === "global_limit") return fail(503, "global_limit");
    if (reserved.error) return fail(500, "limit_unavailable");
    if (reserved.data === null) return fail(429, "daily_limit");
    const slot: string = reserved.data;
    const releaseAndFail = async (status: number, error: string, details: Record<string, unknown> = {}) => {
      await supabase.rpc("release_generation", { p_id: slot });
      return fail(status, error, details);
    };

    const [profile, own] = await Promise.all([loadOrCreateProfile(supabase), listOwn(supabase)]);
    if (!profile || !own) return releaseAndFail(500, "load_failed");
    const { recipeIds = [], ...rest } = references;
    const recipes: NonNullable<GenerateReferences["recipes"]> = [];
    for (const id of recipeIds) {
      const loaded = await loadRecipe(supabase, id);
      if (loaded.status !== "found") return releaseAndFail(400, "unknown_recipe", { id });
      recipes.push({ id, body: loaded.body });
    }
    const modelReferences: GenerateReferences = recipeIds.length > 0 ? { ...rest, recipes } : rest;

    const { attempts, usage } = await runAttempts({
      model: selection.model,
      prompt,
      references: modelReferences,
      equipment: profile.body,
      own,
      dryHopGPerL: defaultDryHopGPerL(styleFamily(prompt).dryHopFamily)!,
      boilTimeMin,
      choices: choiceSentences(selections),
      dryHop: selections.dryHop,
    });
    const last = attempts[attempts.length - 1];
    const valid = attempts.filter((item) => "intent" in item);
    const reported = usage.filter((entry) => entry !== null);
    const sum = (key: keyof ModelUsage) => reported.reduce((total, entry) => total + entry[key], 0);

    const completed = await supabase.rpc("complete_generation", {
      p_id: slot,
      p_model: selection.provider,
      p_provider: selection.provider,
      p_input_tokens: sum("inputTokens"),
      p_output_tokens: sum("outputTokens"),
      p_cost_usd: sum("costUsd"),
      p_intent: valid.length > 0 ? valid[valid.length - 1].intent : null,
      p_validation: attempts.map((item) => ("assembly" in item ? { findings: item.assembly.findings } : item)),
      p_retry_count: attempts.length - 1,
    });
    if (completed.error || completed.data !== true) return fail(500, "record_failed");

    if ("error" in last) return fail(502, last.error);
    if ("problems" in last) return fail(502, "invalid_intent", { problems: last.problems });
    const { body, numbers, findings } = last.assembly;
    const { description, rationale, targets, clone_of: cloneOf } = last.intent;
    const clone = cloneOf !== null || isCloneRequest(prompt);
    return Response.json({
      body,
      numbers,
      findings,
      clone,
      retryCount: attempts.length - 1,
      description: shorten(removeFigures(description), DESCRIPTION_LIMIT),
      rationale: shorten(removeFigures(rationale), RATIONALE_LIMIT),
      targets,
      cloneOf,
    });
  };
}
