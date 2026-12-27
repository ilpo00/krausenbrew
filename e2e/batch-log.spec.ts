import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { localDate, localDateTime } from "../lib/batch/date-fields";
import { newWater, type RecipeBody } from "../lib/recipe/body";
import { enterEditing, lineById, openBatchRows, openLine } from "./editing";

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
    fermentables: [{ id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true }],
    hops: [{ id: "h0", name: "Pellet hop", form: "pellet", massG: 30, alphaAcidPercent: 6, use: "boil", timeMin: 60, temperatureC: null }],
    yeasts: [{ id: "y0", name: "Dry yeast", attenuation: 0.75 }],
    water: newWater(),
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
  await openBatchRows(page);
  return page.url().split("/").pop()!;
}

const calculated = (page: Page, measure: string) =>
  page.getByRole("row", { name: new RegExp(`^${measure}`) }).getByRole("cell").first();
const measured = (page: Page, measure: string) =>
  page.getByRole("row", { name: new RegExp(`^${measure}`) }).getByRole("cell").nth(1);
const sg = (value: string) => new RegExp(`${value.replace(".", "\\.")}\\s*SG`);

async function addReading(page: Page, kind: "og" | "fg", gravity: string) {
  await page.locator("#reading-kind").selectOption(kind);
  await page.locator("#reading-gravity").fill(gravity);
  await page.getByRole("button", { name: "Add reading" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: sg(gravity) })).toBeFocused();
}

const serverReadings = async (api: Awaited<ReturnType<typeof serverClient>>, batchId: string) =>
  ((await api.from("reading").select("gravity_sg, role, source").eq("batch_id", batchId)).data ?? []).map((row) => ({
    gravity: Number(row.gravity_sg),
    role: row.role,
    source: row.source,
  }));

test("redirects to sign-in when signed out", async ({ page }) => {
  await page.goto("/batches/f0000000-0000-0000-0000-000000000001");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("starts a batch, logs details and readings, keeps the frozen numbers and survives a recipe edit", async ({ page, context }) => {
    await signIn(page, "batch");
    const { api, recipeId } = await seedRecipe(page, context);
    const batchId = await brewThis(page);

    const frozenOg = (await calculated(page, "Original gravity").textContent())!;
    const frozenFg = (await calculated(page, "Final gravity").textContent())!;
    const frozenIbu = (await calculated(page, "Bitterness").textContent())!;
    expect(frozenOg).toMatch(/^1\.\d{3}\s*SG$/);
    await expect(page.getByText("Not measured yet")).toHaveCount(2);
    await expect(page.getByRole("link", { name: "Open the recipe" })).toHaveAttribute("href", `/recipes/${recipeId}`);

    await page.locator("#brew-date").fill("2026-12-04");
    await page.locator("#batch-notes").fill("Mashed in at 66 C");
    await page.locator("#batch-notes").blur();
    await expect
      .poll(async () => {
        const { data } = await api.from("batch").select("brew_date, body").eq("id", batchId).single();
        return [data?.brew_date, data?.body.notes];
      })
      .toEqual(["2026-12-04", "Mashed in at 66 C"]);
    await expect(page.getByTestId("save-status")).toHaveText("Saved");

    await addReading(page, "og", "1.052");
    await addReading(page, "fg", "1.011");
    await expect(measured(page, "Original gravity")).toHaveText(sg("1.052"));
    await expect(measured(page, "Final gravity")).toHaveText(sg("1.011"));
    await expect.poll(() => serverReadings(api, batchId)).toHaveLength(2);

    await page.reload();
    await openBatchRows(page);
    await expect(page.locator("#brew-date")).toHaveValue("2026-12-04");
    await expect(page.locator("#batch-notes")).toHaveValue("Mashed in at 66 C");
    await expect(measured(page, "Original gravity")).toHaveText(sg("1.052"));
    await expect(measured(page, "Final gravity")).toHaveText(sg("1.011"));

    await page.locator("#brew-date").fill("2026-12-05");
    await page.locator("#batch-notes").fill("Mashed in at 66 C, 90 min");
    await page.locator("#batch-notes").blur();
    await addReading(page, "og", "1.054");
    await expect(measured(page, "Original gravity")).toHaveText(sg("1.054"));
    await expect.poll(() => serverReadings(api, batchId)).toHaveLength(3);
    await page.reload();
    await openBatchRows(page);
    await expect(page.locator("#brew-date")).toHaveValue("2026-12-05");
    await expect(page.locator("#batch-notes")).toHaveValue("Mashed in at 66 C, 90 min");
    await expect(measured(page, "Original gravity")).toHaveText(sg("1.054"));
    await expect(page.getByRole("listitem").filter({ hasText: /OG/ })).toHaveCount(2);

    await page.goto(`/recipes/${recipeId}`);
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue("Batch log ale");
    const before = (await page.getByTestId("number-og").textContent())!;
    await openLine(lineById(page, "f0"));
    await page.locator("#f0-mass").fill("8");
    await expect
      .poll(async () => (await api.from("recipe").select("body").eq("id", recipeId).single()).data?.body.fermentables[0].massKg)
      .toBe(8);
    await expect(page.getByTestId("number-og")).not.toHaveText(before);
    await expect(page.getByTestId("save-status")).toHaveText("Saved");

    await page.reload();
    await enterEditing(page);
    const link = page.getByRole("link", { name: /Brew date 5 Dec 2026/ });
    await expect(link).toHaveAttribute("href", `/batches/${batchId}`);
    await link.click();
    await openBatchRows(page);
    await expect(calculated(page, "Original gravity")).toHaveText(frozenOg);
    await expect(calculated(page, "Final gravity")).toHaveText(frozenFg);
    await expect(calculated(page, "Bitterness")).toHaveText(frozenIbu);

    await api.from("recipe").delete().eq("id", recipeId);
    await page.reload();
    await openBatchRows(page);
    await expect(page.getByText("This recipe was deleted")).toBeVisible();
    await expect(page.getByRole("link", { name: "Open the recipe" })).toHaveCount(0);
    await expect(calculated(page, "Original gravity")).toHaveText(frozenOg);
  });

  test("keeps the stored status at planned while readings give measured ABV", async ({ page, context }) => {
    await signIn(page, "batch-status");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);

    await addReading(page, "og", "1.051");
    await addReading(page, "fg", "1.012");
    await expect.poll(() => serverReadings(api, batchId)).toHaveLength(2);
    await expect(measured(page, "Alcohol by volume")).toHaveText(/^5\.1\s%$/);
    await expect
      .poll(async () => {
        const { data } = await api.from("batch").select("status, body").eq("id", batchId).single();
        return [data?.status, data?.body.status];
      })
      .toEqual(["planned", "planned"]);
  });

  test("dates a new batch today and lets the date be changed and cleared", async ({ page, context }) => {
    await signIn(page, "batch-date");
    const { api } = await seedRecipe(page, context);
    const before = localDate(new Date());
    const batchId = await brewThis(page);
    const after = localDate(new Date());
    expect([before, after]).toContain(await page.locator("#brew-date").inputValue());

    const stored = async () => {
      const { data } = await api.from("batch").select("brew_date").eq("id", batchId).single();
      return data ? data.brew_date : "no row";
    };
    await page.locator("#brew-date").fill("2026-11-30");
    await expect.poll(stored).toBe("2026-11-30");
    await page.locator("#brew-date").fill("");
    await expect.poll(stored).toBeNull();
    await expect(page.getByTestId("save-status")).toHaveText("Saved");
    await page.reload();
    await openBatchRows(page);
    await expect(page.locator("#brew-date")).toHaveValue("");
  });

  test("opens the calendar on click of a date field, not on focus", async ({ page, context }) => {
    await signIn(page, "batch-picker");
    await seedRecipe(page, context);
    await brewThis(page);
    await page.evaluate(() => {
      const target = window as unknown as { pickers: string[] };
      target.pickers = [];
      HTMLInputElement.prototype.showPicker = function (this: HTMLInputElement) {
        target.pickers.push(this.id);
      };
    });
    const pickers = () => page.evaluate(() => (window as unknown as { pickers: string[] }).pickers);

    await page.locator("#brew-date").focus();
    await page.locator("#reading-time").focus();
    expect(await pickers()).toEqual([]);

    await page.locator("#brew-date").click();
    expect(await pickers()).toEqual(["brew-date"]);
    await page.locator("#reading-time").click();
    expect(await pickers()).toEqual(["brew-date", "reading-time"]);
  });

  test("stores an untouched Measured at as the time of submitting and a changed one as entered", async ({ page, context }) => {
    await signIn(page, "batch-time");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    const time = page.locator("#reading-time");
    const measuredAt = async (gravity: number) => {
      const { data } = await api.from("reading").select("measured_at").eq("batch_id", batchId).eq("gravity_sg", gravity).maybeSingle();
      return data ? Date.parse(data.measured_at) : null;
    };

    await expect(time).toHaveValue(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    await page.waitForTimeout(1500);
    const clicked = Date.now();
    await addReading(page, "og", "1.050");
    await expect.poll(() => measuredAt(1.05)).not.toBeNull();
    expect(await measuredAt(1.05)).toBeGreaterThanOrEqual(clicked);
    expect([localDateTime(new Date(clicked)), localDateTime(new Date())]).toContain(await time.inputValue());

    await time.fill("2026-11-30T08:15");
    await addReading(page, "fg", "1.012");
    await expect.poll(() => measuredAt(1.012)).toBe(new Date("2026-11-30T08:15").getTime());
    await expect(time).not.toHaveValue("2026-11-30T08:15");
    await expect(time).toHaveValue(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  test("shows Saving… at once and until the server acknowledges the edit, then Saved", async ({ page, context }) => {
    await signIn(page, "batch-held");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await expect.poll(async () => (await api.from("batch").select("id").eq("id", batchId)).data?.length).toBe(1);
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
    await page.locator("#batch-notes").fill("Held notes");
    await expect(page.getByTestId("save-status")).toHaveText("Saving…", { timeout: 500 });
    await expect.poll(() => calls, { timeout: 10_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(2_000);
    await expect(page.getByTestId("save-status")).toHaveText("Saving…");

    release();
    await expect(page.getByTestId("save-status")).toHaveText("Saved", { timeout: 10_000 });
    await expect
      .poll(async () => (await api.from("batch").select("body").eq("id", batchId).single()).data?.body.notes)
      .toBe("Held notes");
    await page.unroute("**/rest/v1/rpc/save_document");
  });

  test("keeps a reading added offline and sends it once when the connection is back", async ({ page, context }) => {
    await signIn(page, "batch-offline");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await expect.poll(async () => (await api.from("batch").select("id").eq("id", batchId)).data?.length).toBe(1);

    await context.setOffline(true);
    await addReading(page, "og", "1.049");
    await expect(page.getByTestId("save-status")).toHaveText("Saved on this computer. Will sync when online");
    await expect(page.getByRole("listitem").filter({ hasText: "Saved on this computer" })).toHaveCount(1);
    expect(await serverReadings(api, batchId)).toEqual([]);

    await context.setOffline(false);
    await expect.poll(() => serverReadings(api, batchId), { timeout: 20_000 }).toEqual([{ gravity: 1.049, role: "og", source: "manual" }]);
    await expect(page.getByText("Saved on this computer. Will sync when online")).toHaveCount(0);
    await page.waitForTimeout(1500);
    expect(await serverReadings(api, batchId)).toHaveLength(1);
  });

  test("restores a reading that was not sent before a reload and sends it once", async ({ page, context }) => {
    await signIn(page, "batch-reload");
    const { api } = await seedRecipe(page, context);
    const batchId = await brewThis(page);
    await expect.poll(async () => (await api.from("batch").select("id").eq("id", batchId)).data?.length).toBe(1);

    await page.route("**/rest/v1/reading*", (route) => route.abort());
    await addReading(page, "fg", "1.010");
    await page.reload();
    await openBatchRows(page);
    await expect(page.getByRole("listitem").filter({ hasText: sg("1.010") })).toBeVisible();
    await expect(page.getByTestId("save-status")).toHaveText("Saved on this computer. Will sync when online");
    await expect(page.getByRole("listitem").filter({ hasText: "Saved on this computer" })).toHaveCount(1);
    expect(await serverReadings(api, batchId)).toEqual([]);

    await page.unroute("**/rest/v1/reading*");
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect.poll(() => serverReadings(api, batchId), { timeout: 20_000 }).toEqual([{ gravity: 1.01, role: "fg", source: "manual" }]);
    await page.reload();
    await openBatchRows(page);
    await expect(page.getByRole("listitem").filter({ hasText: sg("1.010") })).toHaveCount(1);
  });

  test("asks for a valid gravity and focuses the field", async ({ page, context }) => {
    await signIn(page, "batch-invalid");
    await seedRecipe(page, context);
    await brewThis(page);
    await page.locator("#reading-gravity").fill("2");
    await page.getByRole("button", { name: "Add reading" }).click();
    await expect(page.locator("#reading-gravity")).toBeFocused();
    await expect(page.locator("#reading-gravity")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText(/Enter a gravity from 0\.990 to 1\.200\s*SG\./)).toBeVisible();
  });

  test("cannot start a batch without numbers and says why", async ({ page }) => {
    await signIn(page, "batch-empty");
    await page.goto("/equipment");
    await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
    await page.goto("/recipes");
    await page.getByRole("button", { name: "New recipe" }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    const button = page.getByRole("button", { name: "Brew this" });
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await expect(page.getByText("Add equipment, a fermentable and a yeast to brew this.")).toBeVisible();
    await button.click({ force: true });
    await expect(page).toHaveURL(/\/recipes\//);
  });
});
