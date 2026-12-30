import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { bicarbonateToAlkalinity, calculateRecipe, calculateWater } from "../packages/brew-calc/src/index";
import { PRESET } from "../lib/equipment/preset";
import { newWater, noSalts, toEngineInputs, type RecipeBody } from "../lib/recipe/body";
import { enterEditing, isNewLook } from "./editing";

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

async function signIn(page: Page, tag: string) {
  const address = `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(address);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("6-digit code").fill(await readCode(address));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/recipes$/);
}

async function serverClient(context: BrowserContext) {
  const cookies = (await context.cookies()).filter((cookie) => /-auth-token(\.\d+)?$/.test(cookie.name));
  const joined = cookies
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((cookie) => decodeURIComponent(cookie.value))
    .join("");
  const raw = joined.startsWith("base64-") ? Buffer.from(joined.slice(7), "base64url").toString() : joined;
  const { access_token: token } = JSON.parse(raw) as { access_token: string };
  return createClient(url!, anonKey!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}


type Ions = { calciumPpm: number; magnesiumPpm: number; sodiumPpm: number; chloridePpm: number; sulfatePpm: number; bicarbonatePpm: number };

const TAP: Ions = { calciumPpm: 50, magnesiumPpm: 10, sodiumPpm: 15, chloridePpm: 30, sulfatePpm: 40, bicarbonatePpm: 122 };
const TARGET: Ions = { calciumPpm: 100, magnesiumPpm: 5, sodiumPpm: 10, chloridePpm: 60, sulfatePpm: 200, bicarbonatePpm: 30 };

const LABELS: Record<keyof Ions, string> = {
  calciumPpm: "Calcium (ppm)",
  magnesiumPpm: "Magnesium (ppm)",
  sodiumPpm: "Sodium (ppm)",
  chloridePpm: "Chloride (ppm)",
  sulfatePpm: "Sulfate (ppm)",
  bicarbonatePpm: "Bicarbonate (ppm)",
};

// The new look's fields drop the unit from each ion's label.
const ion = (label: string) => (isNewLook() ? label.replace(" (ppm)", "") : label);

async function openProfile(page: Page, name: string) {
  if (isNewLook()) await page.getByRole("button", { name: `Edit ${name}`, exact: true }).click();
}

async function openRecipe(page: Page, id: string) {
  await page.goto(`/recipes/${id}`);
  await enterEditing(page);
  await page.getByRole("button", { name: "Water calculator" }).click();
}

const SALT_LABELS = ["Gypsum", "Calcium chloride", "Epsom salt", "Canning salt", "Baking soda", "Slaked lime"];

function source(ions: Ions) {
  return {
    calciumPpm: ions.calciumPpm,
    magnesiumPpm: ions.magnesiumPpm,
    sodiumPpm: ions.sodiumPpm,
    chloridePpm: ions.chloridePpm,
    sulfatePpm: ions.sulfatePpm,
    alkalinityPpmAsCaCO3: bicarbonateToAlkalinity(ions.bicarbonatePpm),
  };
}

async function addProfile(page: Page, name: string, ions: Ions) {
  await page.goto("/water");
  await page.getByRole("button", { name: "New profile" }).click();
  const card = page.getByRole("region", { name: "New profile" });
  await expect(card.getByLabel("Name")).toBeFocused();
  await card.getByLabel("Name").fill(name);
  for (const [key, label] of Object.entries(LABELS)) await card.getByLabel(ion(label)).fill(String(ions[key as keyof Ions]));
  await card.getByRole("button", { name: "Create" }).click();
  await expect(page.getByRole("region", { name })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText(/^Saved\./);
  await expect(page.getByRole("status")).toBeFocused();
}

async function seedRecipe(
  api: Awaited<ReturnType<typeof serverClient>>,
  equipmentId: string,
  name: string,
  water: RecipeBody["water"],
): Promise<{ id: string; body: RecipeBody }> {
  const body: RecipeBody = {
    name,
    styleId: null,
    equipmentProfileId: equipmentId,
    batchSizeL: 23,
    boilTimeMin: 60,
    fermentables: [
      { id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true },
    ],
    hops: [],
    yeasts: [{ id: "y0", name: "Ale yeast", attenuation: 0.75 }],
    water,
  };
  const id = crypto.randomUUID();
  const created = await api
    .from("recipe")
    .insert({ id, name, schema_version: 1, equipment_profile_id: equipmentId, style_id: null, body });
  expect(created.error).toBeNull();
  return { id, body };
}

async function setup(page: Page, context: BrowserContext, tag: string) {
  await signIn(page, tag);
  const api = await serverClient(context);
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  const equipment = await api.from("equipment_profile").select("id").single();
  return { api, equipmentId: equipment.data!.id as string };
}

async function profileIds(api: Awaited<ReturnType<typeof serverClient>>) {
  const rows = (await api.from("water_profile").select("id, name")).data!;
  return Object.fromEntries(rows.map((row) => [row.name as string, row.id as string]));
}

function expected(body: RecipeBody, ions: Ions) {
  const inputs = toEngineInputs(body, PRESET);
  const { volumes } = calculateRecipe(inputs.recipe, inputs.equipment);
  return calculateWater({
    source: source(ions),
    mashSalts: body.water.mashSalts,
    spargeSalts: body.water.spargeSalts,
    mashVolumeL: volumes.mashL,
    spargeVolumeL: volumes.spargeL,
  });
}

const cell = (page: Page, id: string) => page.getByTestId(`water-${id}`);

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/water");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("water chemistry", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("an edit to a profile reaches every recipe that uses it", async ({ page, context }) => {
    const { api, equipmentId } = await setup(page, context, "water-live");
    await addProfile(page, "Tap", TAP);
    await addProfile(page, "Pale ale", TARGET);
    const ids = await profileIds(api);
    const water = { ...newWater(), sourceProfileId: ids["Tap"], targetProfileId: ids["Pale ale"] };
    const first = await seedRecipe(api, equipmentId, "First", water);
    const second = await seedRecipe(api, equipmentId, "Second", water);

    for (const recipe of [first, second]) {
      await openRecipe(page, recipe.id);
      await expect(cell(page, "mash-calcium")).toHaveText("50");
      await expect(cell(page, "mash-calcium-target")).toHaveText("100");
      await expect(cell(page, "mash-calcium-diff")).toHaveText("\u221250");
    }

    await page.goto("/water");
    const tap = page.getByRole("region", { name: "Tap" });
    await openProfile(page, "Tap");
    await tap.getByLabel(ion("Calcium (ppm)")).fill("80");
    await tap.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("status")).toHaveText(/^Saved\./);

    for (const recipe of [first, second]) {
      await openRecipe(page, recipe.id);
      await expect(cell(page, "mash-calcium")).toHaveText("80");
      await expect(cell(page, "sparge-calcium")).toHaveText("80");
      await expect(cell(page, "mash-calcium-diff")).toHaveText("\u221220");
    }
  });

  test("shows the engine's values for a seeded recipe with salts", async ({ page, context }) => {
    const { api, equipmentId } = await setup(page, context, "water-engine");
    await addProfile(page, "Tap", TAP);
    const ids = await profileIds(api);
    const water = {
      sourceProfileId: ids["Tap"],
      targetProfileId: null,
      mashSalts: { ...noSalts(), gypsum: 3.5, calciumChloride: 1.2, bakingSoda: 1, slakedLime: 0.5 },
      spargeSalts: { ...noSalts(), epsomSalt: 2, canningSalt: 0.8 },
    };
    const { id, body } = await seedRecipe(api, equipmentId, "Salted", water);
    const want = expected(body, TAP);

    await openRecipe(page, id);
    for (const stage of ["mash", "sparge"] as const) {
      const result = want[stage];
      const rows: [string, string][] = [
        ["calcium", String(Math.round(result.calciumPpm))],
        ["magnesium", String(Math.round(result.magnesiumPpm))],
        ["sodium", String(Math.round(result.sodiumPpm))],
        ["chloride", String(Math.round(result.chloridePpm))],
        ["sulfate", String(Math.round(result.sulfatePpm))],
        ["bicarbonate", String(Math.round(result.bicarbonatePpm))],
        ["ra", String(Math.round(result.residualAlkalinityPpmAsCaCO3))],
        ["so4-cl", result.sulfateToChlorideRatio.toFixed(1)],
      ];
      for (const [key, text] of rows) await expect(cell(page, `${stage}-${key}`)).toHaveText(text);
    }
    await expect(page.getByLabel("Unverified, ppm as CaCO\u2083")).toHaveCount(1);
  });

  test("recomputes while typing with the network cut", async ({ page, context }) => {
    const { api, equipmentId } = await setup(page, context, "water-typing");
    await addProfile(page, "Tap", TAP);
    const ids = await profileIds(api);
    const { id, body } = await seedRecipe(api, equipmentId, "Typing", { ...newWater(), sourceProfileId: ids["Tap"] });
    await openRecipe(page, id);
    await expect(cell(page, "mash-calcium")).toHaveText("50");
    await expect(page.getByLabel("Gypsum (g), mash")).toBeEditable();

    await context.setOffline(true);
    await page.route("**/*", (route) => route.abort());
    await page.getByLabel("Gypsum (g), mash").fill("4");
    const typed = { ...body, water: { ...body.water, mashSalts: { ...noSalts(), gypsum: 4 } } };
    await expect(cell(page, "mash-calcium")).toHaveText(String(Math.round(expected(typed, TAP).mash.calciumPpm)), {
      timeout: 200,
    });
    await expect(cell(page, "sparge-calcium")).toHaveText("50");
  });

  test("has exactly the six salts per stage, no excluded features, and fits a phone", async ({ page, context }) => {
    const { api, equipmentId } = await setup(page, context, "water-labels");
    await addProfile(page, "Tap", TAP);
    const ids = await profileIds(api);
    const { id } = await seedRecipe(api, equipmentId, "Labels", { ...newWater(), sourceProfileId: ids["Tap"] });
    await page.setViewportSize({ width: 390, height: 844 });
    await openRecipe(page, id);
    const section = page.getByRole("dialog", { name: "Water calculator" });
    await expect(section).toBeVisible();

    const names = await section.locator("input, select, button").evaluateAll((nodes) =>
      nodes.map((node) => (node as HTMLElement).ownerDocument.querySelector(`label[for="${node.id}"]`)?.textContent ?? ""),
    );
    const salts = names.filter((name) => name.includes("(g)"));
    expect(salts).toEqual(SALT_LABELS.flatMap((salt) => [`${salt} (g), mash`, `${salt} (g), sparge`]));
    expect(names.filter((name) => /acid|dilution|\bph\b/i.test(name))).toEqual([]);
    await expect(section.getByText(/acid|dilution|\bph\b/i)).toHaveCount(0);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await page.goto("/water");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  test("calculates salts for a target and adds them to the recipe", async ({ page, context }) => {
    const { api, equipmentId } = await setup(page, context, "water-add");
    await addProfile(page, "Tap", TAP);
    await addProfile(page, "Pale ale", TARGET);
    const ids = await profileIds(api);
    const water = { ...newWater(), sourceProfileId: ids["Tap"], targetProfileId: ids["Pale ale"] };
    const { id } = await seedRecipe(api, equipmentId, "Added", water);
    const stored = async () => ((await api.from("recipe").select("body").eq("id", id).single()).data!.body as RecipeBody).water;

    await openRecipe(page, id);
    const dialog = page.getByRole("dialog", { name: "Water calculator" });
    await dialog.getByRole("button", { name: "Calculate additions" }).click();
    await expect(dialog.getByLabel("Gypsum (g), mash")).not.toHaveValue("0");
    expect((await stored()).mashSalts).toEqual(noSalts());
    await dialog.getByRole("button", { name: "Add to recipe" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Water" })).toContainText("Gypsum");
    await expect.poll(async () => (await stored()).mashSalts.gypsum).toBeGreaterThan(0);
  });

  test("shows None selected and no result when a profile was deleted, without rewriting the recipe", async ({ page, context }) => {
    const { api, equipmentId } = await setup(page, context, "water-deleted");
    await addProfile(page, "Tap", TAP);
    const ids = await profileIds(api);
    const { id } = await seedRecipe(api, equipmentId, "Orphan", { ...newWater(), sourceProfileId: ids["Tap"] });

    await page.goto("/water");
    await openProfile(page, "Tap");
    await page.getByRole("button", { name: "Delete Tap" }).click();
    await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
    await page.getByRole("button", { name: "Delete profile" }).click();
    await expect(page.getByRole("status")).toHaveText("Deleted \u201cTap\u201d.");
    await expect(page.getByRole("status")).toBeFocused();

    await openRecipe(page, id);
    await expect(page.locator("#recipe-water-source")).toHaveValue("");
    await expect(page.getByText("Choose a source water to see the ions.")).toBeVisible();
    await expect(cell(page, "mash-calcium")).toHaveCount(0);
    const stored = (await api.from("recipe").select("body").eq("id", id).single()).data!.body as RecipeBody;
    expect(stored.water.sourceProfileId).toBe(ids["Tap"]);
  });

  test("rejects out-of-range ions inline, focuses the first one and writes nothing", async ({ page, context }) => {
    const { api } = await setup(page, context, "water-invalid");
    await page.goto("/water");
    await page.getByRole("button", { name: "New profile" }).click();
    const card = page.getByRole("region", { name: "New profile" });
    await card.getByLabel("Name").fill("Bad");
    await card.getByLabel(ion("Calcium (ppm)")).fill("1000.5");
    await card.getByLabel(ion("Magnesium (ppm)")).fill("10");
    await card.getByLabel(ion("Sodium (ppm)")).fill("10");
    await card.getByLabel(ion("Chloride (ppm)")).fill("10");
    await card.getByLabel(ion("Sulfate (ppm)")).fill("-1");
    await card.getByLabel(ion("Bicarbonate (ppm)")).fill("10");
    await card.getByRole("button", { name: "Create" }).click();
    await expect(page.getByText("Calcium must be between 0 and 1000 ppm.")).toBeVisible();
    await expect(page.getByText("Sulfate must be between 0 and 1000 ppm.")).toBeVisible();
    await expect(card.getByLabel(ion("Calcium (ppm)"))).toBeFocused();
    await expect(page.getByRole("status")).toHaveText(/out of range/);
    expect((await api.from("water_profile").select("id")).data).toHaveLength(0);

    await card.getByLabel(ion("Calcium (ppm)")).fill("50");
    await card.getByLabel(ion("Sulfate (ppm)")).fill("");
    await card.getByLabel(ion("Bicarbonate (ppm)")).fill(" ");
    await card.getByRole("button", { name: "Create" }).click();
    await expect(page.getByText("Enter a number for sulfate. Use 0 if your water report doesn't list it.")).toBeVisible();
    await expect(page.getByRole("status")).toHaveText("Some fields need a number. Fill in the marked fields, then save.");
    await expect(card.getByLabel(ion("Sulfate (ppm)"))).toBeFocused();
    expect((await api.from("water_profile").select("id")).data).toHaveLength(0);
  });
});

test.describe("water profiles, new look", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");
  test.use({ viewport: { width: 393, height: 852 } });

  const card = (page: Page, name: string) => page.getByRole("region", { name });
  const edit = (page: Page, name: string) => page.getByRole("button", { name: `Edit ${name}`, exact: true });
  const value = (page: Page, name: string, ion: string) =>
    card(page, name).locator("dl > div").filter({ hasText: ion }).locator("dd");
  const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

  async function newLook(page: Page, context: BrowserContext, baseURL: string, tag: string, names: string[] = ["Tap"]) {
    await signIn(page, tag);
    const api = await serverClient(context);
    for (const name of names) {
      const created = await api.from("water_profile").insert({ id: crypto.randomUUID(), name, schema_version: 1, body: TAP });
      expect(created.error).toBeNull();
    }
    await context.addCookies([{ name: "ui", value: "2", url: baseURL }]);
    await page.goto("/water");
    return api;
  }

  test("shows names and ions, and saves from one tap away", async ({ page, context, baseURL }) => {
    await newLook(page, context, baseURL!, "water-v2-save");
    await expect(page.getByRole("heading", { name: "Tap", level: 2 })).toBeVisible();
    for (const [ion, ppm] of [["Calcium", 50], ["Magnesium", 10], ["Sodium", 15], ["Chloride", 30], ["Sulfate", 40], ["Bicarbonate", 122]] as const) {
      await expect(value(page, "Tap", ion)).toHaveText(String(ppm));
      await expect(value(page, "Tap", ion)).toBeVisible();
    }
    await expect(card(page, "Tap").getByLabel("Name")).toBeHidden();
    await expect(card(page, "Tap").getByLabel("Calcium")).toBeHidden();

    await edit(page, "Tap").click();
    await expect(card(page, "Tap").getByLabel("Name")).toBeVisible();
    await card(page, "Tap").getByLabel("Calcium").fill("80");
    await card(page, "Tap").getByRole("button", { name: "Save Tap" }).click();
    await expect(page.getByRole("status")).toHaveText(/^Saved\./);
    await expect(page.getByRole("status")).toBeFocused();
    await expect(value(page, "Tap", "Calcium")).toHaveText("80");
    await expect(card(page, "Tap").getByLabel("Calcium")).toBeVisible();
  });

  test("keeps one draft and returns focus on Cancel", async ({ page, context, baseURL }) => {
    await newLook(page, context, baseURL!, "water-v2-draft", []);
    const add = page.getByRole("button", { name: "New profile" });
    await add.click();
    const name = card(page, "New profile").getByLabel("Name");
    await expect(name).toBeFocused();
    await add.click();
    await expect(card(page, "New profile")).toHaveCount(1);
    await expect(name).toBeFocused();
    await card(page, "New profile").getByRole("button", { name: "Cancel" }).click();
    await expect(card(page, "New profile")).toHaveCount(0);
    await expect(add).toBeFocused();
  });

  test("shows a range error on the focused field", async ({ page, context, baseURL }) => {
    await newLook(page, context, baseURL!, "water-v2-invalid");
    await edit(page, "Tap").click();
    await card(page, "Tap").getByLabel("Sulfate").fill("1001");
    await card(page, "Tap").getByRole("button", { name: "Save Tap" }).click();
    await expect(page.getByText("Sulfate must be between 0 and 1000 ppm.")).toBeVisible();
    await expect(page.getByRole("status")).toHaveText(/out of range/);
    await expect(card(page, "Tap").getByLabel("Sulfate")).toBeVisible();
    await expect(card(page, "Tap").getByLabel("Sulfate")).toBeFocused();
  });

  test("marks a closed card with pending edits as Not saved", async ({ page, context, baseURL }) => {
    await newLook(page, context, baseURL!, "water-v2-unsaved");
    const tap = card(page, "Tap");
    await edit(page, "Tap").click();
    await tap.getByLabel("Calcium").fill("80");
    await edit(page, "Tap").click();
    await expect(tap.getByText("Not saved")).toBeVisible();
    await expect(value(page, "Tap", "Calcium")).toHaveText("50");

    await edit(page, "Tap").click();
    await tap.getByRole("button", { name: "Save Tap" }).click();
    await expect(page.getByRole("status")).toHaveText(/^Saved\./);
    await edit(page, "Tap").click();
    await expect(value(page, "Tap", "Calcium")).toHaveText("80");
    await expect(tap.getByText("Not saved")).toHaveCount(0);

    await edit(page, "Tap").click();
    await tap.getByLabel("Calcium").fill("90");
    await expect(page.getByRole("status")).toHaveCount(0);
  });

  test("deletes from the editor after a confirmation", async ({ page, context, baseURL }) => {
    await newLook(page, context, baseURL!, "water-v2-delete");
    await edit(page, "Tap").click();
    const remove = page.getByRole("button", { name: "Delete Tap" });
    await remove.click();
    await expect(page.getByRole("button", { name: "Keep it" })).toBeFocused();
    await page.getByRole("button", { name: "Keep it" }).click();
    await expect(remove).toBeFocused();
    await remove.click();
    await page.getByRole("button", { name: "Delete profile" }).click();
    await expect(card(page, "Tap")).toHaveCount(0);
    await expect(page.getByRole("status")).toHaveText("Deleted \u201cTap\u201d.");
    await expect(page.getByRole("status")).toBeFocused();
  });

  test("fits 393 and 360 px with a long name, closed and open", async ({ page, context, baseURL }) => {
    const long = "W".repeat(100);
    await newLook(page, context, baseURL!, "water-v2-fits", [long, "Tap"]);
    for (const width of [393, 360]) {
      await page.setViewportSize({ width, height: 852 });
      for (const name of [long, "Tap"]) {
        expect((await edit(page, name).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      expect(await fits(page), `closed at ${width}`).toBe(true);
      await edit(page, long).click();
      await edit(page, "Tap").click();
      await page.getByRole("button", { name: `Delete ${long}` }).click();
      expect(await fits(page), `open at ${width}`).toBe(true);
      await page.getByRole("button", { name: "Keep it" }).click();
      await edit(page, long).click();
      await edit(page, "Tap").click();
    }
  });
});
