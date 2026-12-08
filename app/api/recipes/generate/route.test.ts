import { beforeEach, describe, expect, it, vi } from "vitest";

const createClient = vi.fn();
vi.mock("../../../../lib/supabase/server", () => ({ createClient: () => createClient() }));

import { POST } from "./route";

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
});
