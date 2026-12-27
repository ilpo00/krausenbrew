import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { calculateRecipe } from "../packages/brew-calc/src/index";
import { PRESET } from "../lib/equipment/preset";
import { toEngineInputs, type RecipeBody } from "../lib/recipe/body";
import { enterEditing } from "./editing";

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

const MAX_TABS = 60;

async function tabTo(page: Page, selector: string, key: "Tab" | "Shift+Tab" = "Tab") {
  for (let step = 0; step < MAX_TABS; step++) {
    if (await page.evaluate((css) => document.activeElement?.matches(css) ?? false, selector)) return;
    await page.keyboard.press(key);
  }
  throw new Error(`${selector} was not reached with ${key} in ${MAX_TABS} presses`);
}

// Assumes Linux/Windows select behaviour: ArrowDown on a closed select changes the value (macOS Chrome opens the list).
async function chooseOption(page: Page, selector: string, value: string, key: "Tab" | "Shift+Tab" = "Tab") {
  await tabTo(page, selector, key);
  for (let step = 0; step < 10; step++) {
    if ((await page.evaluate(() => (document.activeElement as HTMLSelectElement).value)) === value) return;
    await page.keyboard.press("ArrowDown");
  }
  throw new Error(`${selector} never reached ${value}`);
}

async function typeInto(page: Page, selector: string, value: string) {
  await tabTo(page, selector);
  await page.keyboard.type(value);
}

async function addFromCatalogue(page: Page, addId: string, search: string) {
  await tabTo(page, `#${addId}`);
  await page.keyboard.press("Enter");
  await expect(page.locator(":focus")).toHaveAttribute("type", "search");
  await page.keyboard.type(search);
  await page.keyboard.press("Enter");
}

const text = (page: Page, id: string) => page.getByTestId(`number-${id}`);

test.describe("recipe editor keyboard only", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("keyboard entry builds a recipe whose Numbers match calculateRecipe on the saved body", async ({ page, context }) => {
    await signIn(page, "keyboard");
    const api = await serverClient(context);

    await page.goto("/equipment");
    await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
    await page.goto("/recipes");
    await page.getByRole("button", { name: "New recipe" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    const id = page.url().split("/").pop()!;
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue("Untitled recipe");

    await tabTo(page, "#recipe-name");
    await page.keyboard.type("Keyboard entry");
    await page.keyboard.press("Enter");
    await typeInto(page, "#recipe-batch", "23");
    await typeInto(page, "#recipe-boil", "30");

    for (const [search, mass] of [["wheat malt", "1.5"], ["english pale ale", "1"], ["pilsner malt", "1"]]) {
      await addFromCatalogue(page, "fermentables-add", search);
      await expect(page.locator(":focus")).toHaveAttribute("id", /-mass$/);
      await page.keyboard.type(mass);
      await page.keyboard.press("Tab");
    }

    await addFromCatalogue(page, "hops-add", "citra");
    await expect(page.locator(":focus")).toHaveAttribute("id", /-mass$/);
    await page.keyboard.type("50");
    await page.keyboard.press("Tab");
    await page.keyboard.type("20");
    await page.keyboard.press("Tab");
    const hopSelect = (suffix: string) => `section[aria-labelledby="hops-title"] select[id$="-${suffix}"]`;
    await chooseOption(page, hopSelect("use"), "hopStand", "Shift+Tab");
    await chooseOption(page, hopSelect("form"), "pellet", "Shift+Tab");

    await addFromCatalogue(page, "yeasts-add", "american ale, dry");
    await expect(page.locator(":focus")).toHaveAttribute("id", /-attenuation$/);
    await page.keyboard.press("Tab");

    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    const saved = await api.from("recipe").select("body").eq("id", id).single();
    expect(saved.error).toBeNull();
    const body = saved.data!.body as RecipeBody;

    expect(body.batchSizeL).toBe(23);
    expect(body.boilTimeMin).toBe(30);
    expect(body.fermentables.map((line) => line.massKg)).toEqual([1.5, 1, 1]);
    expect(body.hops).toHaveLength(1);
    expect(body.hops[0]).toMatchObject({ massG: 50, use: "hopStand", timeMin: 20, form: "pellet" });
    expect(body.fermentables.map((line) => line.name)).toEqual(["Wheat malt", "English pale ale malt", "Pilsner malt"]);
    expect(body.hops[0].name).toBe("Citra");
    expect(body.yeasts).toHaveLength(1);
    expect(body.yeasts[0].name).toBe("Clean American ale, dry");

    const inputs = toEngineInputs(body, PRESET);
    const r = calculateRecipe(inputs.recipe, inputs.equipment);
    await expect(text(page, "og")).toHaveText(r.og.toFixed(3));
    await expect(text(page, "fg")).toHaveText(r.fg.toFixed(3));
    await expect(text(page, "abv")).toHaveText(`${r.abv.toFixed(1)} %`);
    await expect(text(page, "ibu")).toHaveText(`${r.ibu.toFixed(1)} IBU`);
    await expect(text(page, "ebc")).toHaveText(`${r.ebc.toFixed(1)} EBC`);
    await expect(text(page, "pre-boil")).toHaveText(`${r.volumes.preBoilL.toFixed(1)} L`);
    await expect(text(page, "post-boil")).toHaveText(`${r.volumes.postBoilL.toFixed(1)} L`);
    await expect(text(page, "mash")).toHaveText(`${r.volumes.mashL.toFixed(1)} L`);
    await expect(text(page, "sparge")).toHaveText(`${r.volumes.spargeL.toFixed(1)} L`);
  });
});
