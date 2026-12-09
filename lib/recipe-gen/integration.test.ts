import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { loadOrCreateProfile } from "../equipment/repository";
import { FIXTURES } from "./fixtures";
import { createGenerateHandler } from "./handler";
import { FakeModel, type GenerateRequest } from "./model";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

async function readCode(address: string): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const list = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
    const { messages } = (await list.json()) as { messages: { ID: string }[] };
    if (messages.length > 0) {
      const message = await fetch(`${mailpit}/api/v1/message/${messages[0].ID}`);
      const { Text } = (await message.json()) as { Text: string };
      const match = Text.match(/\b(\d{6})\b/);
      if (match) return match[1];
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No sign-in code arrived for ${address}`);
}

async function signedInClient(tag: string): Promise<SupabaseClient> {
  const supabase = createClient(url!, anonKey!, { auth: { persistSession: false, autoRefreshToken: false } });
  const address = `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  expect((await supabase.auth.signInWithOtp({ email: address })).error).toBeNull();
  const verified = await supabase.auth.verifyOtp({ email: address, token: await readCode(address), type: "email" });
  expect(verified.error).toBeNull();
  return supabase;
}

describe.skipIf(!url || !anonKey || !mailpit)("the generator's daily limit against the database", () => {
  it("lets at most 20 of 30 concurrent requests reach the model and leaves one done row per model call", { timeout: 120_000 }, async () => {
    const supabase = await signedInClient("generator-limit");
    expect(await loadOrCreateProfile(supabase)).not.toBeNull();

    const model = new FakeModel(FIXTURES);
    let modelCalls = 0;
    const counting = {
      generate: async (input: GenerateRequest) => {
        modelCalls++;
        await new Promise((resolve) => setTimeout(resolve, 300));
        return model.generate(input);
      },
    };
    const handler = createGenerateHandler({
      createClient: async () => supabase,
      selectModel: () => ({ status: "ready", provider: "fake", model: counting }),
    });
    const request = () =>
      handler(
        new Request("http://localhost:3000/api/recipes/generate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ prompt: "a dry stout", dryHopGPerL: 1 }),
        }),
      );

    const responses = await Promise.all(Array.from({ length: 30 }, request));
    const statuses = responses.map((response) => response.status);
    expect(statuses.filter((status) => status === 200)).toHaveLength(20);
    expect(statuses.filter((status) => status === 429)).toHaveLength(10);
    for (const response of responses.filter((item) => item.status === 429)) {
      expect(await response.json()).toEqual({ error: "daily_limit" });
    }
    expect(modelCalls).toBe(20);

    const rows = await supabase.from("recipe_generation").select("status, model, prompt");
    expect(rows.error).toBeNull();
    expect(rows.data).toHaveLength(modelCalls);
    expect(rows.data!.every((row) => row.status === "done" && row.model === "fake" && row.prompt === "a dry stout")).toBe(true);

    expect((await request()).status).toBe(429);
    expect(modelCalls).toBe(20);
  });
});
