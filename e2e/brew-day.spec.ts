import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { newWater, type RecipeBody } from "../lib/recipe/body";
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

function recipeBody(equipmentId: string): RecipeBody {
  return {
    name: "Batch log ale",
    styleId: null,
    equipmentProfileId: equipmentId,
    batchSizeL: 23,
    boilTimeMin: 60,
    fermentables: [
      { id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true },
      { id: "f1", name: "Lactose", massKg: 0.3, potentialPpg: 37, colourLovibond: 0, use: "late", fermentable: true },
    ],
    hops: [
      { id: "h0", name: "Pellet hop", form: "pellet", massG: 30, alphaAcidPercent: 6, use: "boil", timeMin: 60, temperatureC: null },
      { id: "h1", name: "Dry pellet", form: "pellet", massG: 40, alphaAcidPercent: 6, use: "dryHop", timeMin: 0, temperatureC: null },
    ],
    fermentationSteps: [{ id: "s0", name: "Primary", temperatureC: 18, days: 10 }],
    yeasts: [{ id: "y0", name: "Dry yeast", attenuation: 0.75 }],
    water: newWater(),
    misc: [{ id: "m0", name: "Irish moss", amount: 1, unit: "g", stage: "boil", timeMin: 15, notes: "" }],
  };
}

async function seedRecipe(page: Page, context: BrowserContext) {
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
  await page.goto(`/recipes/${id}`);
  await enterEditing(page);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue(body.name);
  return { api, recipeId: id };
}

async function brewThis(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Brew this" }).click();
  await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Batch log ale", level: 1 })).toBeFocused();
  return page.url().split("/").pop()!;
}

const setUi = (context: BrowserContext, ui: string) =>
  context.addCookies([{ name: "ui", value: ui, url: test.info().project.use.baseURL! }]);

const heading = (page: Page, name: string) => page.getByRole("heading", { name, level: 1 });
const button = (page: Page, name: string | RegExp) => page.getByRole("main").getByRole("button", { name, exact: true });

async function openBrewDay(page: Page, context: BrowserContext, tag: string, ui: string) {
  await signIn(page, tag);
  const { api } = await seedRecipe(page, context);
  const batchId = await brewThis(page);
  const ticked = async () => (await api.from("batch").select("body").eq("id", batchId).maybeSingle()).data?.body.ticked ?? null;
  await expect.poll(async () => (await api.from("batch").select("id").eq("id", batchId)).data?.length).toBe(1);
  await setUi(context, ui);
  await page.goto(`/batches/${batchId}/brew-day`);
  await expect(page.getByTestId("save-status")).toHaveText("Saved");
  return { api, batchId, ticked };
}

const checkboxes = (page: Page) => page.getByRole("checkbox");
const step = (page: Page, name: RegExp) => page.getByRole("checkbox", { name });

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/batches/f0000000-0000-0000-0000-000000000001/brew-day");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("walks the checklist, keeps ticks across reloads and runs no timer unasked", async ({ page, context }) => {
    test.skip(isNewLook(), "v1 checklist; 'walks v2 with Done, Undo and all steps' covers ticks across reloads in v2");
    await signIn(page, "brewday");
    await seedRecipe(page, context);
    const batchId = await brewThis(page);
    const frozenOg = (await page.getByRole("row", { name: /^Original gravity/ }).getByRole("cell").first().textContent())!.trim();

    await page.getByRole("link", { name: "Brew day checklist" }).click();
    await expect(page).toHaveURL(new RegExp(`/batches/${batchId}/brew-day$`));
    await expect(page.getByRole("heading", { name: /Brew day checklist: Batch log ale/, level: 1 })).toBeFocused();
    await expect(page.getByRole("link", { name: "Back to the batch" })).toHaveAttribute("href", `/batches/${batchId}`);

    const titles = await page.locator("ol > li > label").allTextContents();
    expect(titles[0]).toMatch(/^Fill the mash water: \d+(\.\d)?\s*L/);
    expect(titles[1]).toMatch(/^Add the grain/);
    expect(titles[2]).toMatch(/^Mash at 66\s*°C/);
    expect(titles.some((title) => /^Add Pellet hop 30\s*g at 60\s*min/.test(title))).toBe(true);
    expect(titles.some((title) => /^Add Irish moss 1\s*g at 15\s*min/.test(title))).toBe(true);
    const at = (pattern: RegExp) => titles.findIndex((title) => pattern.test(title));
    const order = [/^Add the grain/, /^Add Lactose 0\.3\s*kg at flameout/, /^Record the original gravity/, /^Pitch the yeast/, /^Primary: 18\s*°C for 10\s*days/, /^Dry hop: Dry pellet 40\s*g/].map(at);
    expect(order.every((index) => index >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(titles[at(/^Record the original gravity/)]).toContain(frozenOg);
    expect(at(/^Pitch the yeast/)).toBe(at(/^Record the original gravity/) + 1);
    expect(titles.at(-1)).toMatch(/^Dry hop/);
    await expect(page.getByText("At the end of primary")).toBeVisible();
    expect(await checkboxes(page).count()).toBe(titles.length);

    await step(page, /^Fill the mash water/).check();
    await step(page, /^Mash at/).check();
    await step(page, /^Add Lactose/).check();
    await step(page, /^Primary:/).check();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    await page.reload();
    await expect(step(page, /^Add Lactose/)).toBeChecked();
    await expect(step(page, /^Primary:/)).toBeChecked();
    await expect(step(page, /^Pitch the yeast/)).not.toBeChecked();
    await expect(step(page, /^Fill the mash water/)).toBeChecked();
    await expect(step(page, /^Mash at/)).toBeChecked();
    await expect(step(page, /^Sparge/)).not.toBeChecked();

    await step(page, /^Add Irish moss 1\s*g at 15\s*min/).check();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    await page.reload();
    await expect(step(page, /^Add Irish moss 1\s*g at 15\s*min/)).toBeChecked();

    await step(page, /^Mash at/).uncheck();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    await page.reload();
    await expect(step(page, /^Fill the mash water/)).toBeChecked();
    await expect(step(page, /^Mash at/)).not.toBeChecked();

    await expect(page.locator("[role='timer'], time")).toHaveCount(0);
    await expect(page.getByText(/countdown/i)).toHaveCount(0);
  });

  test("shows Saving… at once and until the server acknowledges the tick, then Saved", async ({ page, context }) => {
    await signIn(page, "brewday-held");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await expect.poll(async () => (await api.from("batch").select("id").eq("id", batchId)).data?.length).toBe(1);
    await page.goto(`/batches/${batchId}/brew-day`);
    await expect(isNewLook() ? button(page, "Done") : step(page, /^Mash at/)).toBeVisible();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");

    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    await page.route("**/rest/v1/rpc/save_document", async (route) => {
      calls += 1;
      await held;
      await route.continue();
    });
    await (isNewLook() ? button(page, "Done").click() : step(page, /^Mash at/).check());
    await expect(page.getByTestId("save-status")).toHaveText("Saving…", { timeout: 500 });
    await expect.poll(() => calls, { timeout: 10_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(2_000);
    await expect(page.getByTestId("save-status")).toHaveText("Saving…");

    release();
    await expect(page.getByTestId("save-status")).toHaveText("Saved", { timeout: 10_000 });
    await expect
      .poll(async () => (await api.from("batch").select("body").eq("id", batchId).single()).data?.body.ticked?.length)
      .toBe(1);
    await page.unroute("**/rest/v1/rpc/save_document");
  });

  test("links to the readings on the batch page and focuses them", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, "brewday-readings");
    await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await page.goto(`/batches/${batchId}/brew-day`);
    if (isNewLook()) {
      await button(page, /^Step \d+ of 14/).click();
      await button(page, /^Record the original gravity/).click();
    }
    await page.getByRole("link", { name: "Go to readings" }).last().click();
    await expect(page).toHaveURL(new RegExp(`/batches/${batchId}#readings-title$`));
    const readings = isNewLook() ? page.locator("summary#readings-title") : page.getByRole("heading", { name: "Readings", level: 2 });
    await expect(readings).toBeFocused();
    await expect(readings).toBeInViewport();
  });

  test("fits 390 px with targets of at least 44 px", async ({ page, context }) => {
    test.skip(isNewLook(), "v1 checkboxes; 'v2 fits 390 px with large targets' covers v2");
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, "brewday-narrow");
    await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await page.goto(`/batches/${batchId}/brew-day`);
    await expect(checkboxes(page).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    for (const box of await checkboxes(page).all()) {
      const rect = await box.boundingBox();
      expect(rect!.width).toBeGreaterThanOrEqual(44);
      expect(rect!.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("carries ticks from v1 to v2 and back", async ({ page, context }) => {
    test.skip(isNewLook(), "sets ui=1 and ui=2 itself; chromium runs it");
    const { ticked } = await openBrewDay(page, context, "brewday-switch", "1");
    await step(page, /^Fill the mash water/).check();
    await expect.poll(ticked).toEqual(["mash-water"]);

    await setUi(context, "2");
    await page.reload();
    await expect(heading(page, "Add the grain")).toBeFocused();
    await button(page, /^Step 2 of 14/).click();
    await expect(button(page, /^Fill the mash water.* Done$/)).toBeVisible();
    await button(page, /^Step 2 of 14/).click();
    await button(page, "Done").click();
    await expect.poll(ticked).toEqual(["mash-water", "grain"]);

    await setUi(context, "1");
    await page.reload();
    await expect(step(page, /^Fill the mash water/)).toBeChecked();
    await expect(step(page, /^Add the grain/)).toBeChecked();
    await expect(step(page, /^Mash at/)).not.toBeChecked();
  });

  test("walks v2 with Done, Undo and all steps, moving focus to the title", async ({ page, context }) => {
    const { ticked } = await openBrewDay(page, context, "brewday-v2", "2");
    await expect(heading(page, "Fill the mash water")).toBeFocused();
    await expect(button(page, "Undo")).toHaveCount(0);

    await button(page, "Done").click();
    await expect(heading(page, "Add the grain")).toBeFocused();
    await button(page, "Done").click();
    await expect(heading(page, "Soak the grain")).toBeFocused();
    await button(page, "Undo").click();
    await expect(heading(page, "Add the grain")).toBeFocused();
    await expect.poll(ticked).toEqual(["mash-water"]);

    await button(page, /^Step 2 of 14/).click();
    await button(page, /^Sparge with/).click();
    await expect(heading(page, "Rinse the grain")).toBeFocused();
    await expect(button(page, /^Step 4 of 14/)).toHaveAttribute("aria-expanded", "false");
    await button(page, "Done").click();
    await expect(heading(page, "Check the kettle before the boil")).toBeFocused();
    await expect.poll(ticked).toEqual(["mash-water", "sparge"]);

    await page.reload();
    await expect(heading(page, "Add the grain")).toBeFocused();
    await expect(button(page, "Undo")).toHaveCount(0);
    await button(page, /^Step 2 of 14/).click();
    await button(page, /^Sparge with/).click();
    await button(page, "Mark as not done").click();
    await expect(heading(page, "Rinse the grain")).toBeVisible();
    await expect(button(page, "Done")).toBeFocused();
    await expect.poll(ticked).toEqual(["mash-water"]);
  });

  test("says all steps are done after the last one, and Undo goes back", async ({ page, context }) => {
    await openBrewDay(page, context, "brewday-v2-end", "2");
    for (let index = 1; index <= 14; index++) {
      await expect(button(page, new RegExp(`^Step ${index} of 14`))).toBeVisible();
      await button(page, "Done").click();
    }
    await expect(heading(page, "All steps are done")).toBeFocused();
    await expect(page.getByRole("link", { name: "Back to the batch" })).toBeVisible();
    await expect(button(page, "All steps")).toBeVisible();
    await button(page, "Undo").click();
    await expect(heading(page, "Add hops to the fermenter")).toBeFocused();
  });

  test("v2 fits 390 px with large targets and the amount as the largest text", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openBrewDay(page, context, "brewday-v2-narrow", "2");
    for (const [stepName, title] of [
      [/^Sparge with/, "Rinse the grain"],
      [/^Record the original gravity/, "Measure the sugar in the wort"],
    ] as const) {
      await button(page, /^Step \d+ of 14/).click();
      await button(page, stepName).click();
      await expect(heading(page, title)).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      for (const target of await page.locator("main :is(a, button, summary)").all()) {
        expect((await target.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      const sizes = await page.evaluate(() => {
        const size = (element: Element) => parseFloat(getComputedStyle(element).fontSize);
        const amount = document.querySelector("[data-testid='step-amount']")!;
        const range = document.createRange();
        range.selectNodeContents(amount);
        return {
          title: size(document.querySelector("h1")!),
          amount: size(amount),
          amountRight: range.getBoundingClientRect().right,
          amountHeight: amount.getBoundingClientRect().height,
          others: Math.max(...[...document.querySelectorAll("body *")].filter((element) => element !== amount).map(size)),
        };
      });
      expect(sizes.title).toBeGreaterThanOrEqual(32);
      expect(sizes.amount).toBeGreaterThan(sizes.others);
      expect(sizes.amountRight).toBeLessThanOrEqual(370);
      expect(sizes.amountHeight).toBeLessThan(sizes.amount * 1.5);
    }
  });

  const beerHeight = (page: Page) => page.locator("[data-beer]").evaluate((element) => element.getBoundingClientRect().height);

  const clickDoneAndSample = (page: Page) =>
    page.evaluate(async () => {
      const beer = document.querySelector("[data-beer]")!;
      const height = () => beer.getBoundingClientRect().height;
      const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
      const before = height();
      [...beer.querySelectorAll("button")].find((button) => button.textContent === "Done")!.click();
      await wait(100);
      const during = height();
      await wait(300);
      return { before, during, after: height() };
    });

  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    test(`v2 raises the beer by one share on Done, ${reducedMotion}`, async ({ page, context }) => {
      await page.emulateMedia({ reducedMotion });
      await openBrewDay(page, context, `brewday-level-${reducedMotion}`, "2");
      const { before, during, after } = await clickDoneAndSample(page);
      expect(after - before).toBeCloseTo((213 - 144) / 14, 0);
      if (reducedMotion === "reduce") {
        expect(during).toBeCloseTo(after, 1);
      } else {
        expect(during).toBeGreaterThan(before + 0.5);
        expect(during).toBeLessThan(after - 0.1);
      }
    });
  }

  test("v2 keeps Done on screen at 360 px and 390 px, empty and full", async ({ page, context }) => {
    await openBrewDay(page, context, "brewday-level-narrow", "2");
    const fits = async (width: number, target: Locator) => {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await expect(target).toBeInViewport({ ratio: 1 });
    };
    for (const width of [360, 390]) await fits(width, button(page, "Done"));
    const empty = await beerHeight(page);
    for (let index = 1; index <= 14; index++) {
      await expect(button(page, new RegExp(`^Step ${index} of 14`))).toBeVisible();
      await button(page, "Done").click();
    }
    await expect(heading(page, "All steps are done")).toBeVisible();
    await expect.poll(() => beerHeight(page)).toBeCloseTo(empty + 213 - 144, 0);
    for (const width of [360, 390]) await fits(width, page.getByRole("link", { name: "Back to the batch" }));
    await button(page, "All steps").click();
    await button(page, /^Fill the mash water/).click();
    for (const width of [360, 390]) await fits(width, button(page, "Mark as not done"));
  });

  for (const ui of ["1", "2"]) {
    const tickFirst = (page: Page) => (ui === "1" ? step(page, /^Fill the mash water/).check() : button(page, "Done").click());

    test.describe(`ui ${ui}`, () => {
      test.skip(() => isNewLook(), "runs with ui=1 and ui=2 itself; chromium runs both");
      test("keeps a tick made offline and sends it once online", async ({ page, context }) => {
        const { ticked } = await openBrewDay(page, context, `brewday-offline-${ui}`, ui);
        await context.setOffline(true);
        await tickFirst(page);
        await expect(page.getByTestId("save-status")).toHaveText("Saved on this computer. Will sync when online");
        await context.setOffline(false);
        await expect(page.getByTestId("save-status")).toHaveText("Saved", { timeout: 20_000 });
        await expect.poll(ticked).toEqual(["mash-water"]);
      });

      test("requests a wake lock when ready and again after it was released", async ({ page, context }) => {
        await page.addInitScript(() => {
          const locks: EventTarget[] = [];
          const request = async () => {
            const lock = Object.assign(new EventTarget(), { release: async () => undefined });
            locks.push(lock);
            return lock;
          };
          Object.defineProperty(navigator, "wakeLock", { value: { request } });
          Object.assign(window, { wakeLocks: locks });
        });
        await openBrewDay(page, context, `brewday-wake-${ui}`, ui);
        const requests = () => page.evaluate(() => (window as unknown as { wakeLocks: EventTarget[] }).wakeLocks.length);
        await expect.poll(requests).toBe(1);
        await page.evaluate(() => {
          (window as unknown as { wakeLocks: EventTarget[] }).wakeLocks[0].dispatchEvent(new Event("release"));
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await expect.poll(requests).toBe(2);
      });
    });
  }
});

for (const ui of ["1", "2"]) {
  test(`records less hop on brew day and offers a way back, ui ${ui}`, async ({ page, context }) => {
    test.skip(!url || !anonKey || !mailpit, "needs Supabase env vars");
    await page.setViewportSize({ width: 390, height: 844 });
    const { api, batchId } = await openBrewDay(page, context, `hop-change-${ui}`, ui);
    if (ui === "2") {
      await button(page, /all steps/).click();
      await page.getByRole("button", { name: /Add Pellet hop 30/ }).click();
    }
    await page.getByText("Change this hop").first().click();
    const panel = page.locator("details", { hasText: "Change this hop" }).first();
    await panel.getByLabel("Grams").fill("20");
    await panel.getByRole("button", { name: "Save change" }).click();
    await expect(page.getByText(/Bitterness now [\d.]+ IBU, planned [\d.]+ IBU/)).toBeVisible();
    await expect(page.getByText("Add Pellet hop 20").first()).toBeVisible();

    await page.getByText("Add a hop").first().click();
    const add = page.locator("details", { hasText: "Add a hop" }).first();
    await add.getByRole("button", { name: "Work out the grams" }).click();
    await expect(add.getByLabel("Grams")).not.toHaveValue("");
    await page.screenshot({ path: `test-results/hop-change-ui${ui}.png`, fullPage: true });
    await add.getByRole("button", { name: "Add to the brew" }).click();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

    const stored = await api.from("batch").select("body").eq("id", batchId).single();
    expect(stored.data?.body.brewedHops).toHaveLength(3);
    expect(stored.data?.body.recipe_snapshot.recipe.hops[0].massG).toBe(30);
    await page.goto(`/batches/${batchId}`);
    await expect(page.getByRole("heading", { name: "Changed on brew day" })).toBeVisible();
  });
}

for (const ui of ["1", "2"]) {
  test(`runs an optional boil timer that survives a reload, ui ${ui}`, async ({ page, context }) => {
    test.skip(!url || !anonKey || !mailpit, "needs Supabase env vars");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await openBrewDay(page, context, `timer-${ui}`, ui);
    if (ui === "2") {
      await button(page, /all steps/).click();
      await page.getByRole("button", { name: /^Boil for 60/ }).click();
    }
    await expect(page.getByRole("timer")).toHaveCount(0);
    const boil = ui === "2" ? page.getByRole("main") : page.locator("ol > li", { has: page.getByText(/^Boil for 60/) });
    await boil.getByRole("button", { name: /^Start 60\s*min timer$/ }).click();
    await expect(page.getByRole("timer")).toHaveText(/^(1:00:00|59:\d\d)$/);
    await expect(page.getByText(/^Now: Add Pellet hop/)).toBeVisible();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    await page.clock.fastForward("30:00");
    await expect(page.getByRole("timer")).toHaveText(/^(30:00|29:\d\d)$/);
    await page.reload();
    await expect(page.getByRole("timer")).toHaveText(/^\d\d:\d\d$/);
    await page.screenshot({ path: `test-results/timer-ui${ui}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.clock.fastForward("40:00");
    await expect(page.getByRole("timer")).toHaveText("Time is up");
  });
}
