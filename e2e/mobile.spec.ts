import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { newWater, type RecipeBody } from "../lib/recipe/body";
import { enterEditing, isNewLook } from "./editing";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

const PUBLIC_PAGES = ["/", "/sign-in", "/starters", "/starters/citra-pale-ale", "/ingredients", "/ingredients/hop/cascade"];
const SIGNED_OUT_MENU = ["Ingredients", "How it works", "Sign in", "Switch to dark theme"];
const SIGNED_IN_LINKS = ["Equipment", "Water", "Library", "Starters", "Serving", "Account"];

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

async function openRecipe(page: Page, id: string) {
  await page.goto(`/recipes/${id}`);
  await enterEditing(page);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue("Phone ale");
}

async function visit(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

const nav = (page: Page, name: "Main" | "Site") => page.getByRole("navigation", { name });
const menuButton = (bar: Locator) => bar.getByRole("button", { name: "Menu" });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function expectOneRow(bar: Locator, items: Locator[]) {
  expect((await bar.boundingBox())!.height).toBeLessThanOrEqual(60);
  const middles = [];
  for (const item of items) {
    await expect(item).toBeVisible();
    const box = (await item.boundingBox())!;
    middles.push(box.y + box.height / 2);
  }
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThanOrEqual(2);
}

async function expectTall(items: Locator[]) {
  for (const item of items) {
    await expect(item).toBeVisible();
    expect((await item.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
}

const smallControls = (page: Page) =>
  page.evaluate(() => {
    const controls = [...document.querySelectorAll("input, select, textarea")].filter(
      (element) => !element.matches("[type=checkbox], [type=radio], [type=range], [type=hidden]") && element.checkVisibility(),
    );
    return {
      count: controls.length,
      small: controls
        .filter((element) => parseFloat(getComputedStyle(element).fontSize) < 16)
        .map((element) => `${element.tagName} ${element.id || element.getAttribute("aria-label")} ${getComputedStyle(element).fontSize}`),
    };
  });

async function expectLargeControls(page: Page) {
  const { count, small } = await smallControls(page);
  expect(count).toBeGreaterThan(0);
  expect(small).toEqual([]);
}

test.use({ viewport: { width: 393, height: 852 } });

test("the signed-out bar is one row with the brand, Starters and Menu", async ({ page }) => {
  test.skip(isNewLook(), "v1 bar layout; nav-v2 checks the v2 signed-out bar is one row");
  await visit(page, "/");
  const bar = nav(page, "Site");
  await expectOneRow(bar, [bar.getByRole("link", { name: "Krausenbrew" }), bar.getByRole("link", { name: "Starters" }), menuButton(bar)]);
  for (const name of SIGNED_OUT_MENU.slice(0, 3)) await expect(bar.getByRole("link", { name })).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Switch to dark theme" })).toHaveCount(0);
});

test("Menu opens and closes the signed-out items", async ({ page }) => {
  test.skip(isNewLook(), "v1 menu items; nav-v2 checks the v2 signed-out menu and its targets");
  await visit(page, "/");
  const bar = nav(page, "Site");
  const button = menuButton(bar);
  const items = [
    ...SIGNED_OUT_MENU.slice(0, 3).map((name) => bar.getByRole("link", { name })),
    bar.getByRole("button", { name: "Switch to dark theme" }),
  ];
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await expectTall(items);
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  for (const item of items) await expect(item).toBeHidden();
});

test("the keyboard opens the menu on its first item and Escape returns to Menu", async ({ page }) => {
  test.skip(isNewLook(), "v1 menu order; nav-v2 checks the v2 signed-out menu by keyboard");
  await visit(page, "/");
  const bar = nav(page, "Site");
  const button = menuButton(bar);
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(bar.getByRole("link", { name: "Ingredients" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest("main"))).toBe(true);
});

test("following a menu link closes the menu and leaves focus on Menu", async ({ page }) => {
  await visit(page, "/");
  const bar = nav(page, "Site");
  const button = menuButton(bar);
  for (const [name, path] of [
    ["Ingredients", /\/ingredients$/],
    ["How it works", /\/#how$/],
    ["Sign in", /\/sign-in$/],
  ] as const) {
    await button.click();
    await bar.getByRole("link", { name }).click();
    await expect(page).toHaveURL(path);
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(button).toBeFocused();
  }
});

test("the theme switch in the menu changes the theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await visit(page, "/");
  const bar = nav(page, "Site");
  await menuButton(bar).click();
  await bar.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(bar.getByRole("button", { name: "Switch to light theme" })).toBeVisible();
});

test("sign-in fields are at least 16 px", async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_EMAIL_SIGN_IN !== "1", "Without email sign-in the page has no fields");
  await visit(page, "/sign-in");
  await expectLargeControls(page);
});

test("card links are at least 44 px wide and tall", async ({ page }) => {
  for (const path of ["/ingredients", "/starters", "/ingredients/hop/cascade"]) {
    await page.goto(path);
    const sizes = await page.locator('a[class*="cardLink"]').evaluateAll((links) =>
      links.map((link) => {
        const { width, height } = link.getBoundingClientRect();
        return { text: link.textContent, width, height };
      }),
    );
    if (path !== "/ingredients/hop/cascade") expect(sizes.length, path).toBeGreaterThan(0);
    expect(sizes.filter(({ width, height }) => width < 44 || height < 44), path).toEqual([]);
  }
});

test("public pages do not scroll horizontally with the menu closed or open", async ({ page }) => {
  for (const path of PUBLIC_PAGES) {
    await visit(page, path);
    expect(await overflow(page), path).toBeLessThanOrEqual(0);
    const button = menuButton(nav(page, "Site"));
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    expect(await overflow(page), `${path} with the menu open`).toBeLessThanOrEqual(0);
  }
});

test.describe("at 600 px", () => {
  test.use({ viewport: { width: 600, height: 852 } });

  test("the signed-out bar has every link and no Menu button", async ({ page }) => {
    test.skip(isNewLook(), "v1 wide bar; v2 keeps the Menu button at every width, so there is no equivalent");
    await visit(page, "/");
    const bar = nav(page, "Site");
    await expect(menuButton(bar)).toHaveCount(0);
    for (const name of ["Krausenbrew", "Starters", ...SIGNED_OUT_MENU.slice(0, 3)]) await expect(bar.getByRole("link", { name })).toBeVisible();
    await expect(bar.getByRole("button", { name: "Switch to dark theme" })).toBeVisible();
  });
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("the bar is one row and the menu holds the rest", async ({ page }) => {
    test.skip(isNewLook(), "v1 signed-in bar; nav-v2 checks the v2 bar is one row and the menu holds the rest");
    await signIn(page, "mobile-nav");
    await page.waitForLoadState("networkidle");
    const bar = nav(page, "Main");
    const button = menuButton(bar);
    const items = [
      ...SIGNED_IN_LINKS.map((name) => bar.getByRole("link", { name })),
      bar.getByRole("button", { name: "Switch to dark theme" }),
      bar.getByRole("button", { name: "Sign out" }),
    ];
    await expectOneRow(bar, [bar.getByRole("link", { name: "Krausenbrew" }), bar.getByRole("link", { name: "Recipes" }), button]);
    for (const item of items) await expect(item).toBeHidden();
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(bar.getByRole("link", { name: "Equipment" })).toBeFocused();
    await expectTall(items);
    await bar.getByRole("link", { name: "Water" }).click();
    await expect(page).toHaveURL(/\/water$/);
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(button).toBeFocused();
  });

  test("Sign out in the menu lands on sign-in with the Site bar", async ({ page }) => {
    await signIn(page, "mobile-sign-out");
    await page.waitForLoadState("networkidle");
    const bar = nav(page, "Main");
    await menuButton(bar).click();
    await bar.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await expect(nav(page, "Site")).toBeVisible();
    await expect(bar).toHaveCount(0);
  });

  test("the bar at 600 px has every link and no Menu button or Sign out", async ({ page }) => {
    test.skip(isNewLook(), "v1 wide bar; v2 keeps the Menu button at every width, so there is no equivalent");
    await page.setViewportSize({ width: 600, height: 852 });
    await signIn(page, "mobile-wide");
    await page.waitForLoadState("networkidle");
    const bar = nav(page, "Main");
    for (const name of ["Krausenbrew", "Recipes", ...SIGNED_IN_LINKS]) await expect(bar.getByRole("link", { name })).toBeVisible();
    await expect(bar.getByRole("link")).toHaveCount(8);
    await expect(bar.getByRole("button", { name: "Switch to dark theme" })).toBeVisible();
    await expect(bar.getByRole("button")).toHaveCount(1);
  });

  test("form fields are at least 16 px on the signed-in pages", async ({ page, context }) => {
    await signIn(page, "mobile-inputs");
    await openRecipe(page, await seedRecipe(page, context));
    await page.getByRole("button", { name: "Add a hop" }).click();
    await expect(page.getByRole("searchbox").or(page.getByRole("combobox", { name: /hop/i })).first()).toBeVisible();
    await expectLargeControls(page);
    for (const path of ["/recipes/create", "/equipment", "/water", "/library", "/account"]) {
      await visit(page, path);
      if (path === "/water") await page.getByRole("button", { name: "New profile" }).click();
      await expectLargeControls(page);
    }
  });

  test("signed-in pages do not scroll horizontally", async ({ page, context }) => {
    test.slow();
    await signIn(page, "mobile-overflow");
    const recipeId = await seedRecipe(page, context);
    await openRecipe(page, recipeId);
    await page.getByRole("button", { name: "Brew this" }).click();
    await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
    const batch = new URL(page.url()).pathname;

    const expectFits = async (path: string) => {
      expect(await overflow(page), path).toBeLessThanOrEqual(0);
    };
    await openRecipe(page, recipeId);
    await expectFits("the recipe editor");
    await page.getByRole("button", { name: "Water calculator" }).click();
    await expect(page.getByText("Typical values, not yet checked against a cited source.")).toBeVisible();
    await expectFits("the water calculator");
    for (const path of [
      "/",
      "/recipes",
      "/recipes/create",
      batch,
      `${batch}/shopping-list`,
      `${batch}/brew-day`,
      "/batches/finished",
      "/batches/archived",
      "/equipment",
      "/water",
      "/library",
      "/serving",
      "/account",
    ]) {
      await visit(page, path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await expectFits(path);
    }
  });
});
