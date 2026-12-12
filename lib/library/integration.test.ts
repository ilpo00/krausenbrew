import { validateFermentable } from "@krausenbrew/brew-calc";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import {
  createIngredient,
  createStyle,
  deleteIngredient,
  deleteStyle,
  listOwn,
  updateIngredient,
  updateStyle,
} from "./repository";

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
  const sent = await supabase.auth.signInWithOtp({ email: address });
  expect(sent.error).toBeNull();
  const verified = await supabase.auth.verifyOtp({ email: address, token: await readCode(address), type: "email" });
  expect(verified.error).toBeNull();
  return supabase;
}

const STYLE_BODY = { ogMin: 1.044, ogMax: 1.056, fgMin: 1.008, fgMax: 1.014, ibuMin: 20, ibuMax: 40, srmMin: 3, srmMax: 7, abvMin: 4.5, abvMax: 5.5 };

describe.skipIf(!url || !anonKey || !mailpit)("custom ingredients and styles against the database", () => {
  it("keeps one user's rows private and stores engine-valid bodies", { timeout: 90_000 }, async () => {
    const userA = await signedInClient("library-a");
    const userB = await signedInClient("library-b");

    const body = { potentialPpg: 36, colourLovibond: 10, fermentable: true };
    const created = await createIngredient(userA, { name: "Integration malt", kind: "fermentable", body });
    expect(created.status).toBe("created");
    const style = await createStyle(userA, { name: "Integration pale", body: STYLE_BODY });
    expect(style.status).toBe("created");

    const own = await listOwn(userA);
    expect(own?.ingredients.map((item) => item.name)).toEqual(["Integration malt"]);
    expect(own?.styles.map((item) => item.name)).toEqual(["Integration pale"]);

    const raw = await userA.from("custom_ingredient").select("kind, schema_version, body");
    expect(raw.error).toBeNull();
    expect(raw.data).toHaveLength(1);
    expect(raw.data![0].kind).toBe("fermentable");
    expect(raw.data![0].schema_version).toBe(1);
    expect(validateFermentable(raw.data![0].body)).toEqual([]);

    const other = await listOwn(userB);
    expect(other).toEqual({ ingredients: [], styles: [] });
  });

  it("lets only the owner update and soft-delete rows, and keeps the deleted rows", { timeout: 90_000 }, async () => {
    const owner = await signedInClient("library-owner");
    const stranger = await signedInClient("library-stranger");

    const body = { potentialPpg: 36, colourLovibond: 10, fermentable: true };
    const ingredient = await createIngredient(owner, { name: "Before malt", kind: "fermentable", body });
    const style = await createStyle(owner, { name: "Before pale", body: STYLE_BODY });
    if (ingredient.status !== "created" || style.status !== "created") throw new Error("seeding failed");
    const ingredientInput = { name: "After malt", body: { ...body, potentialPpg: 30 } };
    const styleInput = { name: "After pale", body: { ...STYLE_BODY, ibuMax: 50 } };

    expect(await updateIngredient(stranger, ingredient.item, ingredientInput)).toEqual({ status: "stale" });
    expect(await updateStyle(stranger, style.item, styleInput)).toEqual({ status: "stale" });
    expect(await deleteIngredient(stranger, ingredient.item)).toEqual({ status: "stale" });
    expect(await deleteStyle(stranger, style.item)).toEqual({ status: "stale" });
    expect(await listOwn(owner)).toEqual({ ingredients: [ingredient.item], styles: [style.item] });

    const savedIngredient = await updateIngredient(owner, ingredient.item, ingredientInput);
    const savedStyle = await updateStyle(owner, style.item, styleInput);
    if (savedIngredient.status !== "saved" || savedStyle.status !== "saved") throw new Error("update failed");
    expect(savedIngredient.item).toEqual({ ...ingredient.item, ...ingredientInput, version: 2 });
    expect(savedStyle.item).toEqual({ ...style.item, ...styleInput, version: 2 });
    expect(await deleteIngredient(owner, ingredient.item)).toEqual({ status: "stale" });

    expect(await deleteIngredient(owner, savedIngredient.item)).toEqual({ status: "deleted" });
    expect(await deleteStyle(owner, savedStyle.item)).toEqual({ status: "deleted" });
    expect(await listOwn(owner)).toEqual({ ingredients: [], styles: [] });
    for (const table of ["custom_ingredient", "style"]) {
      const kept = await owner.from(table).select("version, deleted_at");
      expect(kept.data).toEqual([{ version: 3, deleted_at: expect.any(String) }]);
    }
  });

  it("rejects an out-of-range body at the database", { timeout: 60_000 }, async () => {
    const user = await signedInClient("library-range");
    const direct = await user
      .from("custom_ingredient")
      .insert({ id: crypto.randomUUID(), name: "Bad yeast", kind: "yeast", body: { attenuation: 75 } });
    expect(direct.error?.code).toBe("23514");
  });
});
