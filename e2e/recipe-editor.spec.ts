import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { enterEditing, isNewLook, lineAction, lineById, lineNamed } from "./editing";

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
  await enterEditing(page);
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
    test.skip(isNewLook(), "nav-v2.spec.ts covers the new look's navigation");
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
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue("Golden ale");

    await page.goto("/recipes");
    await expect(page.getByRole("link", { name: "Golden ale" })).toHaveAttribute("href", `/recipes/${id}`);
    await expect(page.getByText(/Updated .*\sUTC/).first()).toBeVisible();
  });

  test("brews with one click straight from the field being typed in", async ({ page }) => {
    await signIn(page, "brew-typing");
    await page.goto("/starters/citra-pale-ale");
    await page.getByRole("button", { name: "Start from this" }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    const brew = page.getByRole("button", { name: "Brew this" });
    await expect(brew).not.toHaveAttribute("aria-disabled");

    await page.locator("#recipe-name").fill("Typed and brewed");
    await brew.click();

    await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/, { timeout: 15_000 });
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Typed and brewed");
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
    await enterEditing(page);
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
    if (isNewLook()) {
      for (const expected of ["fermentables-add", "hops-add", "yeasts-add"]) {
        await page.keyboard.press("Tab");
        expect(await active()).toBe(expected);
      }
    }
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
    const stepActions = isNewLook() ? ["mash-step-1-more"] : ["mash-step-1-up", "mash-step-1-down", "mash-step-1-remove"];
    for (const expected of ["mash-step-1-temperature", "mash-step-1-time", ...stepActions, "mash-add", "misc-add"]) {
      await page.keyboard.press("Tab");
      expect(await active()).toBe(expected);
    }
    if (isNewLook()) {
      await page.locator("#fermentables-add").focus();
    } else {
      await page.keyboard.press("Tab");
      expect(await active()).toBe("fermentables-add");
    }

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
    const moveUp = await lineAction(lineNamed(page, names[1]), `Move ${names[1]} up`);
    await moveUp.focus();
    await page.keyboard.press("Space");
    await expect(page.locator("#fermentables-title + ul > li strong").first()).toHaveText(names[1]);
    await expect(moveUp).toBeFocused();

    await (await lineAction(page.locator("#fermentables-title + ul > li").first(), /^Remove /)).focus();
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
    await (await lineAction(page.locator("#mash-title + ul > li").nth(1), /^Remove /)).click();
    await expect(page.locator("#mash-add")).toBeFocused();
  });

  test.describe("new look lines", () => {
    test.beforeEach(() => test.skip(!isNewLook(), "new look only"));

    const LONG_NAME = "Extra long hop name ".repeat(5).replace(/ $/, "s");

    async function seedLines(page: Page, context: BrowserContext) {
      const api = await serverClient(context);
      await page.goto("/equipment");
      await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
      const equipmentId = (await api.from("equipment_profile").select("id").single()).data!.id as string;
      const malt = (id: string, name: string) => ({ id, name, massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true });
      const hop = (id: string, name: string) => ({ id, name, form: "pellet", massG: 180, alphaAcidPercent: 5, use: "boil", timeMin: 60, temperatureC: null });
      const id = crypto.randomUUID();
      const body = {
        name: "Lines ale",
        styleId: null,
        equipmentProfileId: equipmentId,
        batchSizeL: 23,
        boilTimeMin: 60,
        fermentables: [malt("f1", "Pale malt"), malt("f2", "Wheat malt")],
        hops: [hop("h1", LONG_NAME), hop("h2", "Second hop")],
        yeasts: [{ id: "y1", name: "Ale yeast", attenuation: 0.75 }],
      };
      const created = await api.from("recipe").insert({ id, name: body.name, schema_version: 1, equipment_profile_id: equipmentId, body });
      expect(created.error).toBeNull();
      await page.goto(`/recipes/${id}`);
      await enterEditing(page);
      await expect(page.locator("#recipe-name")).toBeEnabled();
      return { id, api };
    }

    const toggle = (page: Page, id: string) => page.locator(`#${id}-toggle`);
    const more = (page: Page, id: string) => page.locator(`#${id}-more`);

    test("opens and closes a line and works the More menu by keyboard", async ({ page, context }) => {
      await signIn(page, "lines-keys");
      await seedLines(page, context);

      await toggle(page, "f1").focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#f1-mass")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(toggle(page, "f1")).toBeFocused();
      await expect(toggle(page, "f1")).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator("#f1-mass")).toHaveCount(0);

      await page.keyboard.press("Enter");
      const items = lineById(page, "f1").getByRole("menuitem");
      await more(page, "f1").focus();
      await page.keyboard.press("Enter");
      await expect(items.first()).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(items.nth(1)).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("ArrowUp");
      await expect(items.last()).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(items.first()).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(more(page, "f1")).toBeFocused();
      await expect(items).toHaveCount(0);

      await page.keyboard.press("Space");
      await expect(items.first()).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(items).toHaveCount(0);
      await expect(page.locator("#f2-toggle")).toBeFocused();
    });

    test("keeps the menu open and focused on Move down, and Remove focuses the add button", async ({ page, context }) => {
      await signIn(page, "lines-move");
      await seedLines(page, context);
      const rows = page.locator("#fermentables-title + ul > li strong");

      const down = await lineAction(lineById(page, "f1"), "Move Pale malt down");
      await down.focus();
      await page.keyboard.press("Enter");
      await expect(rows).toHaveText(["Wheat malt", "Pale malt"]);
      await expect(down).toBeFocused();
      await expect(more(page, "f1")).toHaveAttribute("aria-expanded", "true");

      await (await lineAction(lineById(page, "f1"), "Remove Pale malt")).press("Enter");
      await expect(rows).toHaveText(["Wheat malt"]);
      await expect(page.locator("#fermentables-add")).toBeFocused();
    });

    test("saves an amount and opens the other line on one click, also on the first edit", async ({ page, context }) => {
      // Nothing scrolls at this height, so scroll anchoring cannot hide a target that moves.
      await page.setViewportSize({ width: 1280, height: 3000 });
      await signIn(page, "lines-click");
      const { id, api } = await seedLines(page, context);
      await toggle(page, "f1").click();
      await expect(page.locator("#f1-mass")).toBeFocused();
      await expect(page.getByRole("heading", { name: /^History/ })).toHaveCount(0);

      await page.keyboard.type("7");
      await toggle(page, "f2").click();

      await expect(toggle(page, "f2")).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator("#f2-mass")).toBeFocused();
      await expect(toggle(page, "f1")).toContainText(/7\s*kg/);
      await expect(page.getByRole("heading", { name: "History (1)" })).toBeVisible();
      await expect.poll(async () => (await api.from("recipe").select("body").eq("id", id).single()).data!.body.fermentables[0].massKg).toBe(7);
    });

    test.describe("touch at 390 px", () => {
      test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

      test("taps a line, More and an item without horizontal scroll, with 44 px targets", async ({ page, context }) => {
        await signIn(page, "lines-touch");
        await seedLines(page, context);
        const noOverflow = async () =>
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        const tallEnough = async (locator: Locator) => expect((await locator.boundingBox())!.height).toBeGreaterThanOrEqual(44);

        await tallEnough(toggle(page, "h1"));
        await toggle(page, "h1").tap();
        await noOverflow();
        await tallEnough(more(page, "h1"));
        await more(page, "h1").tap();
        const items = lineById(page, "h1").getByRole("menuitem");
        await expect(items).toHaveCount(5);
        for (const item of await items.all()) await tallEnough(item);
        await noOverflow();

        await page.getByRole("heading", { name: "Basics" }).tap();
        await expect(items).toHaveCount(0);
        await more(page, "h1").tap();
        await items.filter({ hasText: "Down" }).tap();
        await expect(page.locator("#hops-title + ul > li strong").first()).toHaveText("Second hop");
      });
    });

    test("puts the editor on the foam ground in both themes with no beer colour", async ({ page, context }) => {
      await signIn(page, "lines-ground");
      await seedLines(page, context);
      for (const colorScheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme });
        const { foam, backgrounds, sections } = await page.evaluate(() => {
          const ground = document.querySelector("main > div")!;
          const probe = ground.appendChild(document.createElement("i"));
          probe.style.background = "var(--v2-foam)";
          const foam = getComputedStyle(probe).backgroundColor;
          probe.remove();
          const found = [...ground.querySelectorAll("section")];
          return { foam, sections: found.length, backgrounds: [ground, ...found].map((node) => getComputedStyle(node).backgroundColor) };
        });
        expect(foam).toBe(colorScheme === "light" ? "rgb(255, 255, 255)" : "rgb(20, 16, 11)");
        expect(sections).toBeGreaterThan(5);
        for (const background of backgrounds) expect(background, colorScheme).toBe(foam);
        await expect(page.locator("[data-beer]")).toHaveCount(0);
      }
    });
  });
});
