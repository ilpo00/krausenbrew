import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { newWater, type RecipeBody } from "../lib/recipe/body";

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

function recipeBody(equipmentId: string): RecipeBody {
  const water = newWater();
  water.mashSalts.gypsum = 1.2;
  water.spargeSalts.gypsum = 0.5;
  water.targetProfileId = "preset:ipa";
  return {
    name: "Phone ale",
    styleId: null,
    equipmentProfileId: equipmentId,
    batchSizeL: 23,
    boilTimeMin: 60,
    fermentables: [{ id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true }],
    hops: [{ id: "h0", name: "Cascade", form: "pellet", massG: 30, alphaAcidPercent: 6, use: "boil", timeMin: 60, temperatureC: null }],
    yeasts: [{ id: "y0", name: "Dry yeast", attenuation: 0.75 }],
    water,
    misc: [{ id: "m0", name: "Irish moss", amount: 1, unit: "g", stage: "boil", timeMin: 15, notes: "" }],
  };
}

async function seedRecipe(page: Page, context: BrowserContext): Promise<string> {
  const api = await serverClient(context);
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  const equipment = await api.from("equipment_profile").select("id").single();
  const body = recipeBody(equipment.data!.id as string);
  const id = crypto.randomUUID();
  const created = await api
    .from("recipe")
    .insert({ id, name: body.name, schema_version: 1, equipment_profile_id: body.equipmentProfileId, body });
  expect(created.error).toBeNull();
  return id;
}

const PUBLIC_PAGES = ["/", "/sign-in", "/starters", "/ingredients"];
const DESTINATIONS = ["Krausenbrew", "Recipes", "Equipment", "Water", "Library", "Starters", "Serving", "Account"];

const nav = (page: Page, name: "Main" | "Site") => page.getByRole("navigation", { name });
const menuButton = (bar: Locator) => bar.getByRole("button", { name: "Menu" });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const rect = async (item: Locator) => {
  await expect(item).toBeVisible();
  return (await item.boundingBox())!;
};

async function expectOneRow(items: Locator[]) {
  const boxes = [];
  for (const item of items) boxes.push(await rect(item));
  const middles = boxes.map((box) => box.y + box.height / 2);
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThanOrEqual(2);
  boxes.sort((a, b) => a.x - b.x);
  for (let index = 1; index < boxes.length; index++) expect(boxes[index].x).toBeGreaterThanOrEqual(boxes[index - 1].x + boxes[index - 1].width);
}

async function expectTall(items: Locator[]) {
  for (const item of items) expect((await rect(item)).height).toBeGreaterThanOrEqual(44);
}

const menuItems = (bar: Locator) => [
  ...DESTINATIONS.map((name) => bar.getByRole("link", { name, exact: true })),
  bar.getByRole("button", { name: /Switch to (dark|light) theme/ }),
  bar.getByRole("button", { name: "Sign out" }),
];

const focused = (page: Page) =>
  page.evaluate(() => (document.activeElement?.closest("nav") ? (document.activeElement.textContent ?? "") : null));

async function expectEveryDestinationInRow(page: Page, rowControls: Locator[]) {
  const bar = nav(page, "Main");
  const button = menuButton(bar);
  await expectOneRow([...rowControls, button]);
  await expectTall([...rowControls, button]);
  const top = (await rect(rowControls[0])).y;
  expect((await rect(bar)).y).toBeGreaterThanOrEqual(top - 2);
  expect((await rect(page.getByRole("main"))).y).toBeLessThanOrEqual(1);
  for (const name of DESTINATIONS) await expect(bar.getByRole("link", { name, exact: true })).toBeHidden();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expectTall(menuItems(bar));
  await expectOneRow([...rowControls, button]);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  for (const control of rowControls) await control.click({ trial: true });
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "false");

  await button.focus();
  await page.keyboard.press("Enter");
  await expect(bar.getByRole("link", { name: "Krausenbrew" })).toBeFocused();
  await expect(bar.getByRole("button", { name: "Sign out" })).toBeVisible();
  const reached = [];
  for (let text = await focused(page); text !== null; text = await focused(page)) {
    reached.push(text);
    await page.keyboard.press("Tab");
  }
  for (const name of [...DESTINATIONS, "Sign out"]) expect(reached).toContain(name);
  expect(reached.some((text) => text.includes("theme"))).toBe(true);
  await bar.getByRole("link", { name: "Water" }).focus();
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute("aria-expanded", "false");
}

test.use({ viewport: { width: 393, height: 852 } });

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "ui", value: "2", url: baseURL! }]);
});

test("the signed-out v2 bar is one row with 44 px targets and no horizontal scroll", async ({ page }) => {
  for (const path of PUBLIC_PAGES) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const bar = nav(page, "Site");
    const button = menuButton(bar);
    const row = [...["Krausenbrew", "Starters", "Ingredients"].map((name) => bar.getByRole("link", { name })), button];
    expect((await rect(bar)).height).toBeLessThanOrEqual(60);
    await expectOneRow(row);
    await expectTall(row);
    expect(await overflow(page), path).toBeLessThanOrEqual(0);
    for (const width of [360, 375, 393]) {
      await page.setViewportSize({ width, height: 852 });
      await expectOneRow(row);
    }
    await button.click();
    await expectTall([
      bar.getByRole("link", { name: "How it works" }),
      bar.getByRole("link", { name: "Sign in" }),
      bar.getByRole("button", { name: "Switch to dark theme" }),
    ]);
    expect(await overflow(page), `${path} with the menu open`).toBeLessThanOrEqual(0);
  }
});

test("the signed-out v2 menu works by keyboard", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const bar = nav(page, "Site");
  const button = menuButton(bar);
  await expect(bar).toHaveCSS("font-family", /Gabarito/);
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(bar.getByRole("link", { name: "How it works" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(bar.getByRole("link", { name: "Sign in" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(bar.getByRole("button", { name: "Switch to dark theme" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/#how$/);
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("the bar on /recipes is one row and the menu holds the rest", async ({ page }) => {
    await signIn(page, "nav-v2-bar");
    await page.waitForLoadState("networkidle");
    const bar = nav(page, "Main");
    const button = menuButton(bar);
    const row = [...["Krausenbrew", "Recipes", "Equipment"].map((name) => bar.getByRole("link", { name })), button];
    await expectOneRow(row);
    await expectTall(row);
    expect((await rect(bar)).height).toBeLessThanOrEqual(60);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 360, height: 852 });
    await expectOneRow(row);
    await page.setViewportSize({ width: 393, height: 852 });
    await button.click();
    await expect(bar.getByRole("link", { name: "Water" })).toBeFocused();
    await expectTall(menuItems(bar));
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await bar.getByRole("link", { name: "Equipment" }).click();
    await expect(page).toHaveURL(/\/equipment$/);
    await expect(button).toHaveAttribute("aria-expanded", "false");
  });

  test("the recipe and brew day rows hold the Menu button, and recipe editing has the full bar", async ({ page, context }) => {
    test.slow();
    await signIn(page, "nav-v2-rows");
    const id = await seedRecipe(page, context);
    const main = page.getByRole("main");

    await page.goto(`/recipes/${id}`);
    await expect(page.getByRole("button", { name: "Brew this" })).not.toHaveAttribute("aria-disabled");
    await page.waitForLoadState("networkidle");
    const edit = main.getByRole("button", { name: "Edit", exact: true });
    await expectEveryDestinationInRow(page, [main.getByRole("link", { name: "Recipes" }), edit]);

    await edit.click();
    await expect(page.locator("#recipe-name")).toBeEnabled();
    const bar = nav(page, "Main");
    await expectOneRow([...["Krausenbrew", "Recipes", "Equipment"].map((name) => bar.getByRole("link", { name })), menuButton(bar)]);
    expect((await rect(bar)).height).toBeLessThanOrEqual(60);
    await page.getByRole("button", { name: "Done editing" }).click();

    await page.getByRole("button", { name: "Brew this" }).click();
    await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
    await page.goto(`${new URL(page.url()).pathname}/brew-day`);
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    await page.waitForLoadState("networkidle");
    const rowControls = [
      main.getByRole("link", { name: "Leave" }),
      main.getByRole("link", { name: "Shopping list" }),
      main.getByRole("button", { name: /^Step \d+ of \d+/ }),
    ];
    await expectEveryDestinationInRow(page, rowControls);
    await rowControls[2].click();
    await page.locator("#all-steps button").last().click();
    for (const width of [360, 375, 393]) {
      await page.setViewportSize({ width, height: 740 });
      await expectOneRow([...rowControls, menuButton(nav(page, "Main"))]);
    }

    await menuButton(nav(page, "Main")).click();
    await nav(page, "Main").getByRole("link", { name: "Recipes", exact: true }).click();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(menuButton(nav(page, "Main"))).toHaveAttribute("aria-expanded", "false");
  });
});
