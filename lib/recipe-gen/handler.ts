import type { SupabaseClient } from "@supabase/supabase-js";
import { loadOrCreateProfile } from "../equipment/repository";
import { listOwn } from "../library/repository";
import { loadRecipe } from "../recipe/repository";
import { createClient as createServerClient } from "../supabase/server";
import { assembleRecipe, type Assembly, type Finding } from "./assemble";
import { validateIntent, type IntentProblem, type RecipeIntent } from "./intent";
import type { GenerateReferences } from "./model";
import { selectFromEnv, type ModelSelection } from "./provider";
import { isCloneRequest, parseGenerateRequest } from "./request";

export type GenerateDeps = {
  createClient?: () => Promise<SupabaseClient | null>;
  selectModel?: () => ModelSelection;
};

type Attempt = { intent: RecipeIntent; assembly: Assembly } | { problems: IntentProblem[] } | { error: "model_failed" };

const DAILY_LIMIT = 20;
const DAY_MS = 24 * 60 * 60 * 1000;
const RETRY_KINDS: Finding["kind"][] = ["target-miss", "unresolved", "unresolved-style"];

const withBoilTime = (intent: RecipeIntent, boilTimeMin: number | undefined): RecipeIntent =>
  boilTimeMin === undefined
    ? intent
    : {
        ...intent,
        boilTimeMin,
        hops: intent.hops.map((hop) => (hop.role === "boil" && hop.timeMin > boilTimeMin ? { ...hop, timeMin: boilTimeMin } : hop)),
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
    const { prompt, dryHopGPerL, boilTimeMin, references } = parsed.request;

    const selection = selectModel();
    if (selection.status !== "ready") return fail(503, "not_configured", { reason: selection.reason });

    const since = new Date(Date.now() - DAY_MS).toISOString();
    const counted = await supabase.from("recipe_generation").select("id", { count: "exact", head: true }).gte("created_at", since);
    if (counted.error || counted.count === null) return fail(500, "limit_unavailable");
    if (counted.count >= DAILY_LIMIT) return fail(429, "daily_limit");

    const [profile, own] = await Promise.all([loadOrCreateProfile(supabase), listOwn(supabase)]);
    if (!profile || !own) return fail(500, "load_failed");
    const { recipeIds = [], ...rest } = references;
    const recipes: NonNullable<GenerateReferences["recipes"]> = [];
    for (const id of recipeIds) {
      const loaded = await loadRecipe(supabase, id);
      if (loaded.status !== "found") return fail(400, "unknown_recipe", { id });
      recipes.push({ id, body: loaded.body });
    }
    const modelReferences: GenerateReferences = recipeIds.length > 0 ? { ...rest, recipes } : rest;

    const attempt = async (findings?: Finding[]): Promise<Attempt> => {
      let output: unknown;
      try {
        output = await selection.model.generate({ prompt, references: modelReferences, ...(findings && { findings }) });
      } catch {
        return { error: "model_failed" };
      }
      const checked = validateIntent(output);
      if (!checked.ok) return { problems: checked.problems };
      const assembly = assembleRecipe(withBoilTime(checked.intent, boilTimeMin), profile.body, { dryHopGPerL }, own);
      return { intent: checked.intent, assembly };
    };

    const attempts = [await attempt()];
    const first = attempts[0];
    if ("assembly" in first && first.assembly.findings.some((finding) => RETRY_KINDS.includes(finding.kind))) {
      attempts.push(await attempt(first.assembly.findings));
    }
    const last = attempts[attempts.length - 1];
    const valid = attempts.filter((item) => "intent" in item);

    const recorded = await supabase.from("recipe_generation").insert({
      prompt,
      reference_inputs: references,
      model: selection.provider,
      provider: selection.provider,
      input_tokens: 0,
      output_tokens: 0,
      cost_usd: 0,
      intent: valid.length > 0 ? valid[valid.length - 1].intent : null,
      validation: attempts.map((item) => ("assembly" in item ? { findings: item.assembly.findings } : item)),
      retry_count: attempts.length - 1,
      recipe_id: null,
    });
    if (recorded.error) return fail(500, "record_failed");

    if ("error" in last) return fail(502, "model_failed");
    if ("problems" in last) return fail(502, "invalid_intent", { problems: last.problems });
    const { body, numbers, findings } = last.assembly;
    const { rationale, targets, clone_of: cloneOf } = last.intent;
    const clone = cloneOf !== null || isCloneRequest(prompt);
    return Response.json({ body, numbers, findings, clone, retryCount: attempts.length - 1, rationale, targets, cloneOf });
  };
}
