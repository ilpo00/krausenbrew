import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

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

async function newRecipe(page: Page): Promise<string> {
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  await page.goto("/recipes");
  await page.getByRole("button", { name: "New recipe" }).click();
  await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue("Untitled recipe");
  return page.url().split("/").pop()!;
}

const status = (page: Page) => page.getByTestId("save-status");

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/recipes/f0000000-0000-0000-0000-000000000001");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("shows the navigation on every page with the current one marked", async ({ page }) => {
    await signIn(page, "nav");
    for (const [path, label] of [
      ["/recipes", "Recipes"],
      ["/equipment", "Equipment"],
      ["/library", "Library"],
    ] as const) {
      await page.goto(path);
      const nav = page.getByRole("navigation", { name: "Main" });
      for (const name of ["Recipes", "Equipment", "Library"]) await expect(nav.getByRole("link", { name })).toBeVisible();
      await expect(nav.locator('[aria-current="page"]')).toHaveText(label);
      await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
    }
  });

  test("creates a recipe, saves an edit without a button and keeps it across a reload", async ({ page, context }) => {
    await signIn(page, "editor");
    const api = await serverClient(context);
    const id = await newRecipe(page);

    await page.locator("#recipe-name").fill("Golden ale");
    await expect
      .poll(async () => (await api.from("recipe").select("name").eq("id", id).maybeSingle()).data?.name)
      .toBe("Golden ale");
    await expect(status(page)).toHaveText("Saved");

    await page.reload();
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue("Golden ale");

    await page.goto("/recipes");
    await expect(page.getByRole("link", { name: "Golden ale" })).toHaveAttribute("href", `/recipes/${id}`);
    await expect(page.getByText(/Updated .*\sUTC/).first()).toBeVisible();
  });

  test("shows Saving… until the server acknowledges the edit, then Saved", async ({ page, context }) => {
    await signIn(page, "held");
    const api = await serverClient(context);
    const id = await newRecipe(page);
    await expect.poll(async () => (await api.from("recipe").select("id").eq("id", id)).data?.length).toBe(1);
    await expect(status(page)).toHaveText("Saved");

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
    await page.locator("#recipe-name").fill("Held ale");
    await expect(status(page)).toHaveText("Saving…", { timeout: 500 });
    await expect.poll(() => calls, { timeout: 10_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(2_000);
    await expect(status(page)).toHaveText("Saving…");

    release();
    await expect(status(page)).toHaveText("Saved", { timeout: 10_000 });
    await expect
      .poll(async () => (await api.from("recipe").select("name").eq("id", id).single()).data?.name)
      .toBe("Held ale");
    await page.unroute("**/rest/v1/rpc/save_document");
  });

  test("restores an edit from the local draft when reloading before the server has it", async ({ page, context }) => {
    await signIn(page, "draft");
    const api = await serverClient(context);
    const id = await newRecipe(page);
    await expect.poll(async () => (await api.from("recipe").select("id").eq("id", id)).data?.length).toBe(1);
    await expect(status(page)).toHaveText("Saved");

    await page.route("**/rest/v1/rpc/save_document", (route) => route.abort());
    await page.locator("#recipe-name").fill("Draft only");
    await page.locator("#recipe-name").blur();
    await page.reload();
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue("Draft only");
    expect((await api.from("recipe").select("name").eq("id", id).single()).data?.name).toBe("Untitled recipe");

    await page.unroute("**/rest/v1/rpc/save_document");
    await expect
      .poll(async () => (await api.from("recipe").select("name").eq("id", id).single()).data?.name, { timeout: 20_000 })
      .toBe("Draft only");
    await expect(status(page)).toHaveText("Saved");
  });

  test("keeps an offline edit, then syncs it and logs one failure and one recovery", async ({ page, context }) => {
    await signIn(page, "offline");
    const api = await serverClient(context);
    const id = await newRecipe(page);
    await expect.poll(async () => (await api.from("recipe").select("id").eq("id", id)).data?.length).toBe(1);
    await expect(status(page)).toHaveText("Saved");

    await context.setOffline(true);
    await page.locator("#recipe-name").fill("Written offline");
    await page.locator("#recipe-name").blur();
    await expect(status(page)).toHaveText("Saved on this computer. Will sync when online", { timeout: 15_000 });

    await context.setOffline(false);
    await expect(status(page)).toHaveText("Saved", { timeout: 30_000 });
    await expect
      .poll(async () => (await api.from("recipe").select("name").eq("id", id).single()).data?.name)
      .toBe("Written offline");

    await expect
      .poll(async () => (await api.from("client_event").select("kind, payload").eq("subject_id", id)).data?.length, {
        timeout: 20_000,
      })
      .toBe(2);
    const events = (await api.from("client_event").select("kind, payload").eq("subject_id", id)).data!;
    const failed = events.filter((event) => event.kind === "save_failed");
    const recovered = events.filter((event) => event.kind === "save_recovered");
    expect(failed).toHaveLength(1);
    expect(recovered).toHaveLength(1);
    expect(recovered[0].payload.failure_id).toBe(failed[0].payload.failure_id);
    expect((await api.from("pilot_s3").select("id")).data).toEqual([]);
  });

  test("adds, reorders and removes lines with the keyboard and keeps focus on the right control", async ({ page }) => {
    await signIn(page, "keyboard");
    await page.route("**/rest/v1/rpc/save_document", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ status: "ok", version: 1 }) }),
    );
    await page.route("**/rest/v1/client_event*", (route) => route.fulfill({ status: 201, body: "" }));
    await newRecipe(page);
    const active = () => page.evaluate(() => document.activeElement?.id ?? "");

    await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
    await page.keyboard.press("Tab");
    expect(await active()).toBe("recipe-name");
    for (const expected of ["recipe-style", "recipe-equipment", "recipe-batch", "recipe-boil"]) {
      await page.keyboard.press("Tab");
      expect(await active()).toBe(expected);
    }
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Go to library" })).toBeFocused();
    const salts = ["gypsum", "calciumChloride", "epsomSalt", "canningSalt", "bakingSoda", "slakedLime"];
    const waterStops = ["recipe-water-source", "recipe-water-target"];
    for (const expected of waterStops) {
      await page.keyboard.press("Tab");
      expect(await active()).toBe(expected);
    }
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Manage water profiles" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "water page" })).toBeFocused();
    for (const expected of salts.flatMap((salt) => [`water-mash-${salt}`, `water-sparge-${salt}`])) {
      await page.keyboard.press("Tab");
      expect(await active()).toBe(expected);
    }
    for (const expected of ["mash-step-1-temperature", "mash-step-1-time", "mash-step-1-up", "mash-step-1-down", "mash-step-1-remove", "mash-add", "misc-add"]) {
      await page.keyboard.press("Tab");
      expect(await active()).toBe(expected);
    }
    await page.keyboard.press("Tab");
    expect(await active()).toBe("fermentables-add");

    await page.keyboard.press("Enter");
    await expect(page.locator("#fermentables-search")).toBeFocused();
    await page.keyboard.type("pilsner");
    await page.keyboard.press("Enter");
    await expect(page.locator("#fermentables-title + ul > li")).toHaveCount(1);
    await expect(page.locator(":focus")).toHaveAttribute("id", /-mass$/);

    await page.keyboard.type("5");
    await page.keyboard.press("Enter");
    await expect(page.locator("#fermentables-search")).toBeFocused();
    await page.keyboard.type("pale");
    await page.keyboard.press("Enter");
    await expect(page.locator("#fermentables-title + ul > li")).toHaveCount(2);
    await expect(page.locator(":focus")).toHaveAttribute("id", /-mass$/);

    const names = await page.locator("#fermentables-title + ul > li strong").allTextContents();
    const moveUp = page.getByRole("button", { name: `Move ${names[1]} up` });
    await moveUp.focus();
    await page.keyboard.press("Space");
    await expect(page.locator("#fermentables-title + ul > li strong").first()).toHaveText(names[1]);
    await expect(moveUp).toBeFocused();

    await page.locator("#fermentables-title + ul > li").first().getByRole("button", { name: /^Remove / }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#fermentables-title + ul > li")).toHaveCount(1);
    await expect(page.locator("#fermentables-add")).toBeFocused();
  });

  test("adds a mash step, focuses it, and the final gravity follows the steps", async ({ page }) => {
    await signIn(page, "mash");
    await page.route("**/rest/v1/rpc/save_document", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ status: "ok", version: 1 }) }),
    );
    await page.route("**/rest/v1/client_event*", (route) => route.fulfill({ status: 201, body: "" }));
    await newRecipe(page);
    await page.locator("#fermentables-add").click();
    await page.locator("#fermentables-search").fill("pilsner");
    await page.keyboard.press("Enter");
    await page.keyboard.type("5");
    await page.keyboard.press("Tab");
    await page.locator("#yeasts-add").click();
    await page.locator("#yeasts-search").fill("a");
    await page.keyboard.press("Enter");
    const fg = page.getByTestId("number-fg");
    await expect(fg).not.toHaveText("–");
    const before = await fg.textContent();

    await page.locator("#mash-step-1-temperature").fill("72");
    await page.locator("#mash-step-1-temperature").blur();
    await expect(fg).not.toHaveText(before!);

    await page.locator("#mash-add").click();
    await expect(page.locator("#mash-title + ul > li")).toHaveCount(2);
    await expect(page.locator("#mash-title + ul > li").nth(1).getByLabel("Temperature")).toBeFocused();
    await page.locator("#mash-title + ul > li").nth(1).getByRole("button", { name: /^Remove / }).click();
    await expect(page.locator("#mash-add")).toBeFocused();
  });
});
