import { calculateRecipe } from "@krausenbrew/brew-calc";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { expectedValues, userRecipes } from "../../packages/brew-calc/test/adapters/fixtures";
import { toRecipe } from "../../packages/brew-calc/test/adapters/grainfather";
import { toEngineEquipment, validateBody } from "./body";
import { PRESET, PRESET_KEY } from "./preset";
import { loadOrCreateProfile, saveProfile } from "./repository";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;
const TOLERANCE = 1e-9;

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

describe.skipIf(!url || !anonKey || !mailpit)("equipment profile against the database", () => {
  it("stores the preset and reproduces the golden recipes from it", { timeout: 60_000 }, async () => {
    const supabase = createClient(url!, anonKey!, { auth: { persistSession: false, autoRefreshToken: false } });
    const address = `integration-${Date.now()}@example.com`;
    const sent = await supabase.auth.signInWithOtp({ email: address });
    expect(sent.error).toBeNull();
    const verified = await supabase.auth.verifyOtp({ email: address, token: await readCode(address), type: "email" });
    expect(verified.error).toBeNull();

    const created = await loadOrCreateProfile(supabase);
    expect(created).not.toBeNull();
    const again = await loadOrCreateProfile(supabase);
    expect(again?.id).toBe(created!.id);

    const rows = await supabase.from("equipment_profile").select("id, version, preset_key, schema_version, body");
    expect(rows.error).toBeNull();
    expect(rows.data).toHaveLength(1);
    expect(rows.data![0].preset_key).toBe(PRESET_KEY);
    expect(rows.data![0].schema_version).toBe(1);
    const stored = validateBody(rows.data![0].body);
    expect(stored.ok && stored.body).toEqual(PRESET);
    if (!stored.ok) return;

    const equipment = toEngineEquipment(stored.body);
    const byId = new Map(userRecipes().map((r) => [r.id, r]));
    for (const id of [456586, 473040, 970328]) {
      const recipe = byId.get(id)!;
      const result = calculateRecipe({ ...toRecipe(recipe), efficiency: stored.body.efficiency }, equipment);
      const expected = expectedValues(recipe);
      for (const field of ["og", "fg", "srm", "ibu", "abv"] as const) {
        expect(Math.abs(result[field] - expected[field]), `${id} ${field}`).toBeLessThanOrEqual(TOLERANCE);
      }
    }

    const saved = await saveProfile(supabase, created!, { ...PRESET, boilOffLPerHour: 3 });
    expect(saved.status).toBe("saved");
    const stale = await saveProfile(supabase, created!, { ...PRESET, boilOffLPerHour: 2 });
    expect(stale.status).toBe("conflict");
  });
});
