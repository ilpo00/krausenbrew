import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { newWater, type RecipeBody } from "../lib/recipe/body";
import { enterEditing, isNewLook, openRow } from "./editing";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

const NAME = "Dashboard ale with a deliberately long name that has to wrap on a phone";
const UUID = /\/recipes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const REJECTED_KIND = {
  code: "23514",
  message: 'new row for relation "client_event" violates check constraint "client_event_kind_known"',
};

const catalogue = (file: string) =>
  (JSON.parse(readFileSync(new URL(`../packages/catalog/data/${file}`, import.meta.url), "utf8")) as { items: { id: string; name: string }[] }).items;
const hops = catalogue("hops.json");
const fermentables = catalogue("fermentables.json");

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
  return {
    name: NAME,
    styleId: null,
    equipmentProfileId: equipmentId,
    batchSizeL: 23,
    boilTimeMin: 60,
    fermentables: [{ id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true }],
    hops: [{ id: "h0", name: "Pellet hop", form: "pellet", massG: 30, alphaAcidPercent: 6, use: "boil", timeMin: 60, temperatureC: null }],
    yeasts: [{ id: "y0", name: "Dry yeast", attenuation: 0.75 }],
    water: newWater(),
  };
}

async function seedRecipe(page: Page, context: BrowserContext, tag: string, name = NAME) {
  await signIn(page, tag);
  const api = await serverClient(context);
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  const equipment = await api.from("equipment_profile").select("id").single();
  const body = { ...recipeBody(equipment.data!.id as string), name };
  const recipeId = crypto.randomUUID();
  const created = await api
    .from("recipe")
    .insert({ id: recipeId, name: body.name, schema_version: 1, equipment_profile_id: body.equipmentProfileId, body });
  expect(created.error).toBeNull();
  return { api, recipeId };
}

async function buildAroundPick(page: Page) {
  const build = panel(page, "Build around");
  const name = (await build.getByRole("heading", { level: 3 }).textContent())!;
  const hop = (await build.getByText("Hop", { exact: true }).count()) > 0;
  const id = (hop ? hops : fermentables).find((item) => item.name === name)!.id;
  return { name, payload: { kind: hop ? "hop" : "malt", id } };
}

const panel = (page: Page, name: string) => page.locator("main section").filter({ has: page.getByRole("heading", { name, level: 2 }) });
const stripValue = (page: Page, name: string, label: string) => panel(page, name).locator(`dt:text-is("${label}") + dd`);

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("shows the dashboard for a new user, then the latest recipe and batch, and fits 390 px", async ({ page, context }) => {
    await signIn(page, "dashboard");

    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(isNewLook() ? "Home" : "Welcome back");
    await expect(page.getByRole("heading", { name: "Start your first recipe", level: 2 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Build around", level: 2 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Batches", level: 2 })).toHaveCount(0);
    await expect(panel(page, "Start your first recipe").getByRole("link", { name: "Browse starter recipes" })).toHaveAttribute("href", "/starters");

    const api = await serverClient(context);
    expect((await api.from("equipment_profile").select("name")).data).toEqual([{ name: "Brew Monk 30 L" }]);

    await page.goto("/equipment");
    await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
    const equipment = await api.from("equipment_profile").select("id").single();
    const body = recipeBody(equipment.data!.id as string);
    const recipeId = crypto.randomUUID();
    const created = await api
      .from("recipe")
      .insert({ id: recipeId, name: body.name, schema_version: 1, equipment_profile_id: body.equipmentProfileId, body });
    expect(created.error).toBeNull();

    await page.goto(`/recipes/${recipeId}`);
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue(NAME);
    const editorOg = (await page.getByTestId("number-og").textContent())!;
    expect(editorOg).toMatch(/^1\.\d{3}$/);

    await page.goto("/");
    await expect(panel(page, "Continue").getByRole("heading", { name: NAME, level: 3 })).toBeVisible();
    await expect(stripValue(page, "Continue", "OG")).toHaveText(editorOg);
    await expect(panel(page, "Batches")).toContainText("No batches in progress. Open a recipe and choose Brew this.");
    await panel(page, "Continue").getByRole("link", { name: "Open recipe" }).click();
    await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}$`));
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue(NAME);

    await page.getByRole("button", { name: "Brew this" }).click();
    await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
    const batchId = page.url().split("/").pop()!;
    await expect(page.getByRole("heading", { name: NAME, level: 1 })).toBeFocused();
    await openRow(page, "Readings");
    await page.locator("#reading-kind").selectOption("og");
    await page.locator("#reading-gravity").fill("1.049");
    await page.getByRole("button", { name: "Add reading" }).click();
    await expect.poll(async () => (await api.from("reading").select("gravity_sg").eq("batch_id", batchId)).data?.length).toBe(1);

    await page.goto("/");
    const batches = panel(page, "Batches");
    await expect(batches.getByRole("heading", { name: NAME, level: 3 })).toBeVisible();
    await expect(stripValue(page, "Batches", "Expected OG")).toHaveText(editorOg);
    await expect(stripValue(page, "Batches", "Latest gravity")).toHaveText("1.049");
    await expect(stripValue(page, "Batches", "Brew date")).not.toHaveText("");
    await expect(batches.getByRole("link", { name: "Batch log" })).toHaveAttribute("href", `/batches/${batchId}`);
    await expect(batches.getByRole("link", { name: "Shopping list" })).toHaveAttribute("href", `/batches/${batchId}/shopping-list`);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(isNewLook() ? "Home" : "Welcome back");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const targets = page.locator("main section").locator("a, button");
    expect(await targets.allTextContents()).toEqual([
      ...(isNewLook() ? ["Brew day checklist"] : []),
      "Open recipe",
      "All recipes",
      "Batch log",
      "Brew day checklist",
      "Shopping list",
      "Finished batches",
      expect.stringMatching(/^Start a recipe with /),
    ]);
    for (const target of await targets.all()) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await page.locator(isNewLook() ? "main" : "main header").getByRole("button", { name: "New recipe" }).boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await batches.getByRole("link", { name: "Brew day checklist" }).click();
    await expect(page).toHaveURL(new RegExp(`/batches/${batchId}/brew-day$`));
    const brewDayTitle = isNewLook() ? "Fill the mash water" : new RegExp(`Brew day checklist: ${NAME}`);
    await expect(page.getByRole("heading", { name: brewDayTitle, level: 1 })).toBeVisible();

    await page.goto(`/batches/${batchId}`);
    await page.getByRole("button", { name: "Mark as finished" }).click();
    await expect.poll(async () => (await api.from("batch").select("status").eq("id", batchId).single()).data?.status).toBe("done");
    await page.goto("/");
    await expect(batches).toContainText("No batches in progress");
    await expect(batches.getByRole("heading", { level: 3 })).toHaveCount(0);
    await expect(batches.getByRole("link", { name: "Finished batches" })).toHaveAttribute("href", "/batches/finished");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test("queues home_continue from Open recipe and ingredient_started from Build around", async ({ page, context }) => {
    const { api, recipeId } = await seedRecipe(page, context, "dashboard-events");
    const events = (kind: string) =>
      expect.poll(async () => (await api.from("client_event").select("kind, subject_table, subject_id, payload").eq("kind", kind)).data, {
        timeout: 15_000,
      });

    await page.goto("/");
    await panel(page, "Continue").getByRole("link", { name: "Open recipe" }).click();
    await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}$`));
    await events("home_continue").toEqual([{ kind: "home_continue", subject_table: "recipe", subject_id: recipeId, payload: { target: "recipe" } }]);

    await page.goto("/");
    const pick = await buildAroundPick(page);
    await panel(page, "Build around").getByRole("button", { name: `Start a recipe with ${pick.name}` }).click();
    await expect(page).toHaveURL(UUID);
    const startedId = page.url().match(UUID)![1];
    expect(startedId).not.toBe(recipeId);
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue(`${pick.name} recipe`);
    await events("ingredient_started").toEqual([{ kind: "ingredient_started", subject_table: "recipe", subject_id: startedId, payload: pick.payload }]);
  });

  test("opens and starts recipes when the server rejects the new event kinds", async ({ page, context }) => {
    const { api, recipeId } = await seedRecipe(page, context, "dashboard-rejected");
    let rejected = 0;
    await page.route("**/rest/v1/client_event*", (route) => {
      rejected += 1;
      return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify(REJECTED_KIND) });
    });

    await page.goto("/");
    await panel(page, "Continue").getByRole("link", { name: "Open recipe" }).click();
    await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}$`));
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue(NAME);
    await expect.poll(() => rejected).toBeGreaterThan(0);
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);

    await page.goto("/");
    const pick = await buildAroundPick(page);
    await panel(page, "Build around").getByRole("button", { name: `Start a recipe with ${pick.name}` }).click();
    await expect(page).toHaveURL(UUID);
    const startedId = page.url().match(UUID)![1];
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue(`${pick.name} recipe`);
    await expect.poll(async () => (await api.from("recipe").select("id").eq("id", startedId)).data?.length, { timeout: 15_000 }).toBe(1);
    await expect.poll(() => rejected).toBeGreaterThan(1);
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
    await page.goto("/");
    await expect(page.locator("main").getByRole("alert")).toHaveCount(0);
    expect((await api.from("client_event").select("id").in("kind", ["home_continue", "ingredient_started"])).data).toEqual([]);
  });

  test("shows the unsynced local name of the latest recipe in Continue", async ({ page, context }) => {
    const { api, recipeId } = await seedRecipe(page, context, "dashboard-draft");
    await page.goto(`/recipes/${recipeId}`);
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue(NAME);
    await expect(page.getByTestId("save-status")).toHaveText("Saved");

    await page.route("**/rest/v1/rpc/save_document*", (route) => route.abort());
    await page.locator("#recipe-name").fill("Renamed on this computer");
    await page.locator("#recipe-name").blur();
    await expect(page.getByTestId("save-status")).not.toHaveText("Saved");

    await page.goto("/");
    const continuePanel = panel(page, "Continue");
    await expect(continuePanel.getByRole("heading", { level: 3 })).toHaveText("Renamed on this computer");
    expect((await api.from("recipe").select("name").eq("id", recipeId).single()).data?.name).toBe(NAME);
    await continuePanel.getByRole("link", { name: "Open recipe" }).click();
    await expect(page).toHaveURL(new RegExp(`/recipes/${recipeId}$`));
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue("Renamed on this computer");
  });
});

const CARDS = ["continue-title", "batches-title", "build-around-title"];
const card = (page: Page, id: string) => page.locator(`main section[aria-labelledby="${id}"]`);

async function openNewLookDashboard(
  page: Page,
  context: BrowserContext,
  baseURL: string,
  { tag, name = NAME, batches = 1 }: { tag: string; name?: string; batches?: number },
) {
  const { api, recipeId } = await seedRecipe(page, context, tag, name);
  for (let count = 1; count <= batches; count++) {
    await page.goto(`/recipes/${recipeId}`);
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toHaveValue(name);
    await page.getByRole("button", { name: "Brew this" }).click();
    await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
    await expect.poll(async () => (await api.from("batch").select("id")).data?.length).toBe(count);
  }
  await context.addCookies([{ name: "ui", value: "2", url: baseURL }]);
  await page.setViewportSize({ width: 393, height: 852 });
  await page.goto("/");
  await expect(card(page, "batches-title").getByRole("listitem")).toHaveCount(batches);
}

test.describe("new look", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("the recipe list and dashboard fit 390 px with 44 px targets", async ({ page, context, baseURL }) => {
    const { api, recipeId } = await seedRecipe(page, context, "dashboard-v2");
    await page.goto(`/recipes/${recipeId}`);
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toHaveValue(NAME);
    await page.getByRole("button", { name: "Brew this" }).click();
    await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
    const batchId = page.url().split("/").pop()!;
    await expect.poll(async () => (await api.from("batch").select("id").eq("id", batchId)).data?.length).toBe(1);

    await context.addCookies([{ name: "ui", value: "2", url: baseURL! }]);
    await page.setViewportSize({ width: 390, height: 844 });

    const fits = async (targets: Locator) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      expect(await targets.count()).toBeGreaterThan(0);
      for (const target of await targets.all()) expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    };

    await page.goto("/recipes");
    await expect(page.locator("main li[data-beer]")).toHaveCount(1);
    await fits(page.locator("main").locator("li, li a, header a, header button"));

    await page.goto("/");
    await expect(page.locator('section[aria-labelledby="next-title"]').getByRole("link", { name: "Brew day checklist" })).toHaveAttribute(
      "href",
      `/batches/${batchId}/brew-day`,
    );
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Home");
    await fits(page.locator("main").locator("section, section a, section button").or(page.getByRole("button", { name: "New recipe" })));
  });

  test("new look cards have no box", async ({ page, context, baseURL }) => {
    await openNewLookDashboard(page, context, baseURL!, { tag: "dashboard-v2-box" });
    let bottom: number | null = null;
    for (const id of CARDS) {
      const section = card(page, id);
      for (const side of ["top", "right", "bottom", "left"]) await expect(section).toHaveCSS(`border-${side}-width`, "0px");
      await expect(section).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(section).toHaveCSS("border-radius", "0px");
      const box = (await section.boundingBox())!;
      if (bottom !== null) expect(box.y - bottom).toBeGreaterThanOrEqual(27.5);
      bottom = box.y + box.height;
    }
  });

  test("new look cards keep every action at 393 and 360 px", async ({ page, context, baseURL }) => {
    await openNewLookDashboard(page, context, baseURL!, { tag: "dashboard-v2-actions" });
    const targets = page.locator(CARDS.map((id) => `main section[aria-labelledby="${id}"] :is(a, button)`).join(", "));
    for (const width of [393, 360]) {
      await page.setViewportSize({ width, height: 852 });
      await expect(targets).toHaveCount(7);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      for (const target of await targets.all()) {
        const box = (await target.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        expect(await target.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
      }
    }
    const start = card(page, "build-around-title").getByRole("button", { name: /^Start a recipe with / });
    await expect(start).toHaveCSS("border-radius", "999px");
    await start.focus();
    await expect(start).toHaveCSS("outline-style", "solid");
  });

  test("new look long batch name wraps at 360 px", async ({ page, context, baseURL }) => {
    const name = "Imperialsmokedbalticporterwithoakchipsandaverylongnameindeed";
    expect(name).toHaveLength(60);
    await openNewLookDashboard(page, context, baseURL!, { tag: "dashboard-v2-long", name });
    await page.setViewportSize({ width: 360, height: 800 });
    const row = card(page, "batches-title").getByRole("listitem");
    const heading = row.getByRole("heading", { name, level: 3 });
    const [rowBox, headingBox] = [(await row.boundingBox())!, (await heading.boundingBox())!];
    expect(headingBox.x + headingBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width + 0.5);
    expect(headingBox.height).toBeGreaterThan(await heading.evaluate((element) => 1.5 * parseFloat(getComputedStyle(element).fontSize)));
    expect(await heading.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });

  test("new look batch rows are separated by lines only between rows", async ({ page, context, baseURL }) => {
    await openNewLookDashboard(page, context, baseURL!, { tag: "dashboard-v2-lines", batches: 2 });
    const rows = card(page, "batches-title").getByRole("listitem");
    await expect(rows.nth(0)).toHaveCSS("border-top-width", "0px");
    await expect(rows.nth(1)).toHaveCSS("border-top-width", "1px");
    await expect(rows.nth(1)).toHaveCSS("border-top-style", "solid");
    for (const row of await rows.all()) await expect(row).toHaveCSS("border-bottom-width", "0px");
  });
});
