import { beforeEach, describe, expect, it, vi } from "vitest";

const createClient = vi.fn();
vi.mock("../../../../lib/supabase/server", () => ({ createClient: () => createClient() }));

import { DEEPSEEK_TIMEOUT_MS } from "../../../../lib/recipe-gen/deepseek";
import { PROVIDERS } from "../../../../lib/recipe-gen/provider";
import { maxDuration, POST } from "./route";

const call = () =>
  POST(
    new Request("http://localhost:3000/api/recipes/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prompt: "a dry stout", dryHopGPerL: 1 }),
    }),
  );

describe("POST /api/recipes/generate", () => {
  beforeEach(() => createClient.mockReset());

  it("answers 401 without a Supabase client", async () => {
    createClient.mockResolvedValue(null);
    const res = await call();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "unauthenticated" });
  });

  it("answers 401 for a signed-out session", async () => {
    createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: null }, error: null }) } });
    const res = await call();
    expect(res.status).toBe(401);
  });

  it("answers not_configured for a signed-in user while no provider exists", async () => {
    vi.stubEnv("RECIPE_MODEL_PROVIDER", "");
    createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) } });
    const res = await call();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured", reason: "provider_unset" });
    vi.unstubAllEnvs();
  });

  it("answers not_configured with unknown_provider when the fake flag is set on Vercel", async () => {
    vi.stubEnv("RECIPE_MODEL_FAKE", "1");
    vi.stubEnv("RECIPE_MODEL_PROVIDER", "fake");
    vi.stubEnv("RECIPE_MONTHLY_COST_CEILING_USD", "1");
    vi.stubEnv("VERCEL", "1");
    createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) } });
    const res = await call();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "not_configured", reason: "unknown_provider" });
    expect(Object.keys(PROVIDERS)).toEqual(["deepseek"]);
    vi.unstubAllEnvs();
  });

  it("allows two DeepSeek calls within maxDuration", () => {
    expect(2 * DEEPSEEK_TIMEOUT_MS).toBeLessThan(maxDuration * 1000);
  });

  it("gets past the provider check with the fake flag off Vercel", async () => {
    vi.stubEnv("RECIPE_MODEL_FAKE", "1");
    vi.stubEnv("RECIPE_MODEL_PROVIDER", "fake");
    vi.stubEnv("RECIPE_MONTHLY_COST_CEILING_USD", "1");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    createClient.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) },
      rpc: async () => ({ data: null, error: null }),
    });
    const res = await call();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "daily_limit" });
    vi.unstubAllEnvs();
  });

  it("answers 503 global_limit, not 429, when the reservation signals the monthly limit", async () => {
    vi.stubEnv("RECIPE_MODEL_FAKE", "1");
    vi.stubEnv("RECIPE_MODEL_PROVIDER", "fake");
    vi.stubEnv("RECIPE_MONTHLY_COST_CEILING_USD", "1");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    createClient.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) },
      rpc: async () => ({ data: null, error: { message: "global_limit" } }),
    });
    const res = await call();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "global_limit" });
    vi.unstubAllEnvs();
  });
});
