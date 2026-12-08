import { DeepSeekModel } from "./deepseek";
import { FIXTURES } from "./fixtures";
import { FakeModel, type RecipeModel } from "./model";

export type ProviderEnv = Record<string, string | undefined>;

export type ModelSelection =
  | { status: "ready"; provider: string; model: RecipeModel }
  | { status: "not_configured"; reason: "provider_unset" | "cost_ceiling_unset" | "unknown_provider" };

export const PROVIDERS: Record<string, () => RecipeModel> = {
  deepseek: () => new DeepSeekModel({ apiKey: process.env.DEEPSEEK_API_KEY }),
};

export function testProviders(env: ProviderEnv): Record<string, () => RecipeModel> {
  if (env.RECIPE_MODEL_FAKE !== "1" || (env.VERCEL ?? "") !== "" || (env.VERCEL_ENV ?? "") !== "") return {};
  return { fake: () => new FakeModel(FIXTURES) };
}

export const selectFromEnv = (env: ProviderEnv): ModelSelection => selectModel(env, { ...PROVIDERS, ...testProviders(env) });

export function selectModel(env: ProviderEnv, providers: Record<string, () => RecipeModel>): ModelSelection {
  const provider = env.RECIPE_MODEL_PROVIDER ?? "";
  if (provider === "") return { status: "not_configured", reason: "provider_unset" };
  const ceiling = Number(env.RECIPE_MONTHLY_COST_CEILING_USD ?? "");
  if (!Number.isFinite(ceiling) || ceiling <= 0) return { status: "not_configured", reason: "cost_ceiling_unset" };
  if (!Object.hasOwn(providers, provider)) return { status: "not_configured", reason: "unknown_provider" };
  return { status: "ready", provider, model: providers[provider]() };
}
