import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { newWater, type RecipeBody } from "../lib/recipe/body";
import { enterEditing, openRow, setLook } from "./editing";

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

type Api = Awaited<ReturnType<typeof serverClient>>;

async function setUp(page: Page, context: BrowserContext, tag: string) {
  await signIn(page, tag);
  const api = await serverClient(context);
  await page.goto("/equipment");
  await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
  const equipment = await api.from("equipment_profile").select("id").single();
  return { api, equipmentId: equipment.data!.id as string };
}

async function seedRecipe(api: Api, equipmentId: string, name: string): Promise<string> {
  const body: RecipeBody = {
    name,
    styleId: null,
    equipmentProfileId: equipmentId,
    batchSizeL: 23,
    boilTimeMin: 60,
    fermentables: [{ id: "f0", name: "Pale malt", massKg: 5, potentialPpg: 37, colourLovibond: 2, use: "mash", fermentable: true }],
    hops: [{ id: "h0", name: "Pellet hop", form: "pellet", massG: 30, alphaAcidPercent: 6, use: "boil", timeMin: 60, temperatureC: null }],
    yeasts: [{ id: "y0", name: "Dry yeast", attenuation: 0.75 }],
    water: newWater(),
  };
  const id = crypto.randomUUID();
  const created = await api.rpc("save_document", {
    p_table: "recipe",
    p_id: id,
    p_expected_version: 0,
    p_schema_version: 1,
    p_body: body,
  });
  expect(created.data?.status).toBe("ok");
  return id;
}

const status = (page: Page) => page.getByTestId("save-status");
const deleteButton = (page: Page) => page.getByRole("button", { name: "Delete recipe" });
const dialog = (page: Page) => page.getByRole("dialog", { name: /^Delete / });
const inDialog = (page: Page, name: string) => dialog(page).getByRole("button", { name, exact: true });
const recipesHeading = (page: Page) => page.getByRole("heading", { name: "Your recipes", level: 1 });
const noRecipe = (page: Page) => page.getByText("We couldn't find this recipe.");
const noBatch = (page: Page) => page.getByText("We couldn't find this batch.");

async function brewThis(page: Page, api: Api, name: string): Promise<string> {
  await page.getByRole("button", { name: "Brew this" }).click();
  await expect(page).toHaveURL(/\/batches\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name, level: 1 })).toBeFocused();
  const id = page.url().split("/").pop()!;
  await expect.poll(async () => (await api.from("batch").select("id").eq("id", id)).data?.length).toBe(1);
  await expect(status(page)).toHaveText("Saved", { timeout: 15_000 });
  return id;
}

async function openRecipePage(page: Page, id: string, name: string) {
  await page.goto(`/recipes/${id}`);
  await enterEditing(page);
  await expect(page.locator("#recipe-name")).toBeEnabled();
  await expect(page.locator("#recipe-name")).toHaveValue(name);
}

const deletedAt = async (api: Api, table: "recipe" | "batch", id: string) =>
  (await api.from(table).select("deleted_at").eq("id", id).single()).data!.deleted_at as string | null;

const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

const draftKeys = (page: Page) =>
  page.evaluate(async () => {
    const keys: string[] = [];
    for (const { name } of await indexedDB.databases()) {
      if (!name?.startsWith("krausenbrew-drafts-")) continue;
      const db = await new Promise<IDBDatabase>((resolve) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
      });
      const found = await new Promise<IDBValidKey[]>((resolve) => {
        const request = db.transaction("drafts").objectStore("drafts").getAllKeys();
        request.onsuccess = () => resolve(request.result);
      });
      keys.push(...found.map(String));
      db.close();
    }
    return keys;
  });

test.describe("signed in", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("deletes a recipe with its batches and leaves the others", async ({ page, context }) => {
    test.setTimeout(90_000);
    const { api, equipmentId } = await setUp(page, context, "delete");
    const doomed = await seedRecipe(api, equipmentId, "Doomed ale");
    const kept = await seedRecipe(api, equipmentId, "Kept ale");

    await openRecipePage(page, kept, "Kept ale");
    const keptBatch = await brewThis(page, api, "Kept ale");
    await openRecipePage(page, doomed, "Doomed ale");
    const first = await brewThis(page, api, "Doomed ale");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/recipes");
    await page.getByRole("link", { name: "Doomed ale", exact: true }).click();
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue("Doomed ale");
    await page.locator(`a[href="/batches/${first}"]`).click();
    await expect(page).toHaveURL(new RegExp(`/batches/${first}$`));
    await openRow(page, "Links");
    await page.getByRole("link", { name: "Open the recipe" }).click();
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(page.locator("#recipe-name")).toHaveValue("Doomed ale");

    const copy = (await api.from("batch").select("body").eq("id", first).single()).data!.body;
    const second = crypto.randomUUID();
    const added = await api.rpc("save_document", {
      p_table: "batch",
      p_id: second,
      p_expected_version: 0,
      p_schema_version: 1,
      p_body: copy,
    });
    expect(added.data?.status).toBe("ok");

    await noOverflow(page);
    expect((await deleteButton(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.locator("#recipe-name").fill("Doomed ale, renamed just before");
    await deleteButton(page).click();
    await expect(dialog(page)).toHaveAccessibleName("Delete “Doomed ale, renamed just before”?");
    await expect(dialog(page)).toContainText("batches (brewing records, including readings and notes) are removed too");
    await expect(dialog(page)).toContainText("This recipe has 2 batches.");
    await expect(inDialog(page, "Cancel")).toBeFocused();
    await noOverflow(page);
    const box = (await dialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    for (const name of ["Cancel", "Delete"]) {
      expect((await inDialog(page, name).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(deleteButton(page)).toBeFocused();
    await deleteButton(page).click();
    await inDialog(page, "Cancel").click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(deleteButton(page)).toBeFocused();
    expect(await deletedAt(api, "recipe", doomed)).toBeNull();
    expect(await deletedAt(api, "batch", first)).toBeNull();
    expect(await deletedAt(api, "batch", second)).toBeNull();

    await page.route("**/rest/v1/rpc/delete_recipe*", (route) => route.abort());
    await deleteButton(page).click();
    await expect(dialog(page)).toContainText("This recipe has 2 batches.");
    await inDialog(page, "Delete").click();
    await expect(dialog(page).getByRole("alert")).toContainText("Couldn't delete this recipe.");
    await expect(inDialog(page, "Retry")).toBeVisible();
    await expect(inDialog(page, "Cancel")).toBeVisible();
    expect(await deletedAt(api, "recipe", doomed)).toBeNull();
    await page.unroute("**/rest/v1/rpc/delete_recipe*");
    await inDialog(page, "Retry").click();

    await expect(page).toHaveURL(/\/recipes$/);
    await expect(recipesHeading(page)).toBeFocused();
    await expect(page.getByRole("link", { name: "Kept ale", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /Doomed ale/ })).toHaveCount(0);

    const gone = (await api.from("recipe").select("name, deleted_at").eq("id", doomed).single()).data!;
    expect(gone.name).toBe("Doomed ale, renamed just before");
    expect(gone.deleted_at).not.toBeNull();
    expect(await deletedAt(api, "batch", first)).not.toBeNull();
    expect(await deletedAt(api, "batch", second)).not.toBeNull();
    expect(await deletedAt(api, "recipe", kept)).toBeNull();
    expect(await deletedAt(api, "batch", keptBatch)).toBeNull();
    expect((await draftKeys(page)).filter((key) => [doomed, first, second].some((id) => key.endsWith(id)))).toEqual([]);

    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/batches/${first}$`));
    await expect(noBatch(page)).toBeVisible();
    await expect(page.locator("#batch-notes")).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/recipes/${doomed}$`));
    await expect(noRecipe(page)).toBeVisible();
    await expect(page.locator("#recipe-name")).toHaveCount(0);

    await page.goBack();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(page.getByRole("link", { name: "Kept ale", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /Doomed ale/ })).toHaveCount(0);

    await page.goto(`/recipes/${doomed}`);
    await expect(noRecipe(page)).toBeVisible();
    for (const path of [`/batches/${first}`, `/batches/${first}/brew-day`, `/batches/${second}/shopping-list`, `/batches/${first}/shopping-list`]) {
      await page.goto(path);
      await expect(noBatch(page)).toBeVisible();
    }

    await openRecipePage(page, kept, "Kept ale");
    await page.goto(`/batches/${keptBatch}`);
    await expect(page.getByRole("heading", { name: "Kept ale", level: 1 })).toBeVisible();
    await expect(page.locator("#batch-notes")).toBeEnabled();
  });

  test("other open tabs end on not found and cannot bring the recipe back", async ({ page, context }) => {
    test.setTimeout(90_000);
    const { api, equipmentId } = await setUp(page, context, "delete-tabs");
    const recipe = await seedRecipe(api, equipmentId, "Tabbed ale");
    await openRecipePage(page, recipe, "Tabbed ale");
    const brewDayBatch = await brewThis(page, api, "Tabbed ale");
    await openRecipePage(page, recipe, "Tabbed ale");
    const pageBatch = await brewThis(page, api, "Tabbed ale");
    await openRecipePage(page, recipe, "Tabbed ale");

    const other = await context.newPage();
    await other.goto(`/recipes/${recipe}`);
    await enterEditing(other);
    await expect(other.getByRole("button", { name: "Open in another tab: edit here instead" })).toBeVisible();
    await expect(deleteButton(other)).toHaveAttribute("aria-disabled", "true");
    await expect(other.getByText("Edit this recipe in this tab to delete it.")).toBeVisible();
    await deleteButton(other).click({ force: true });
    await expect(dialog(other)).toHaveCount(0);

    const takeOver = (tab: Page) => tab.getByRole("button", { name: "Open in another tab: edit here instead" });
    await deleteButton(page).click();
    await expect(dialog(page)).toBeVisible();
    await takeOver(other).click();
    await enterEditing(other);
    await expect(other.locator("#recipe-name")).toBeEnabled();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator("#recipe-lock-notice")).toBeFocused();
    await expect(deleteButton(page)).toHaveAttribute("aria-disabled", "true");
    await takeOver(page).click();
    await enterEditing(page);
    await expect(page.locator("#recipe-name")).toBeEnabled();
    await expect(other.locator("#recipe-name")).toBeDisabled();

    const brewDay = await context.newPage();
    await setLook(context, "1");
    await brewDay.goto(`/batches/${brewDayBatch}/brew-day`);
    await expect(brewDay.getByRole("checkbox").first()).toBeEnabled();
    await setLook(context, "2");
    const batchPage = await context.newPage();
    await batchPage.goto(`/batches/${pageBatch}`);
    await expect(batchPage.locator("#batch-notes")).toBeEnabled();

    await deleteButton(page).click();
    await expect(dialog(page)).toContainText("This recipe has 2 batches.");
    await inDialog(page, "Delete").click();
    await expect(recipesHeading(page)).toBeFocused();

    await expect(noRecipe(other)).toBeVisible();
    await expect(other.locator("#recipe-name")).toHaveCount(0);

    await brewDay.getByRole("checkbox").first().click();
    await expect(noBatch(brewDay)).toBeFocused();
    await expect(brewDay.getByRole("checkbox")).toHaveCount(0);
    await openRow(batchPage, "Notes");
    await batchPage.locator("#batch-notes").fill("Written after the delete");
    await batchPage.locator("#batch-notes").blur();
    await expect(noBatch(batchPage)).toBeFocused();
    await expect(batchPage.locator("#batch-notes")).toHaveCount(0);

    for (const tab of [other, brewDay, batchPage]) {
      await expect(status(tab)).toHaveCount(0);
      await expect(tab.getByText(/Saving…|Saved/)).toHaveCount(0);
      await expect.poll(async () => (await draftKeys(tab)).filter((key) => key.endsWith(brewDayBatch) || key.endsWith(pageBatch))).toEqual([]);
    }
    expect(await deletedAt(api, "recipe", recipe)).not.toBeNull();
    for (const id of [brewDayBatch, pageBatch]) {
      const { data } = await api.from("batch").select("deleted_at, body").eq("id", id).single();
      expect(data!.deleted_at).not.toBeNull();
      expect(data!.body.notes).toBe("");
      expect(data!.body.ticked ?? []).toEqual([]);
    }
  });

  test("an editor whose recipe was deleted elsewhere drops its edit and shows not found", async ({ page, context }) => {
    const { api, equipmentId } = await setUp(page, context, "delete-elsewhere");
    const live = await seedRecipe(api, equipmentId, "Open ale");
    await openRecipePage(page, live, "Open ale");
    await expect(status(page)).toHaveText("Saved");
    expect((await api.rpc("delete_recipe", { p_id: live })).data).toEqual({ status: "ok", batches: 0 });
    await page.locator("#recipe-name").fill("Edited after the delete");
    await page.locator("#recipe-name").blur();
    await expect(noRecipe(page)).toBeFocused();
    await expect(status(page)).toHaveCount(0);
    await expect(page.locator("#recipe-name")).toHaveCount(0);
    await expect.poll(async () => (await draftKeys(page)).filter((key) => key.endsWith(live))).toEqual([]);

    const stale = await seedRecipe(api, equipmentId, "Offline ale");
    await openRecipePage(page, stale, "Offline ale");
    await page.route("**/rest/v1/rpc/save_document*", (route) => route.abort());
    await page.locator("#recipe-name").fill("Typed offline");
    await expect(status(page)).toHaveText("Saved on this computer. Will sync when online", { timeout: 15_000 });
    await page.goto("/recipes");
    expect((await draftKeys(page)).filter((key) => key.endsWith(stale))).toHaveLength(1);
    expect((await api.rpc("delete_recipe", { p_id: stale })).data).toEqual({ status: "ok", batches: 0 });
    await page.unroute("**/rest/v1/rpc/save_document*");
    await page.goto(`/recipes/${stale}`);
    await expect(noRecipe(page)).toBeFocused();
    await expect(status(page)).toHaveCount(0);
    await expect.poll(async () => (await draftKeys(page)).filter((key) => key.endsWith(stale))).toEqual([]);

    const refused = await seedRecipe(api, equipmentId, "Refused ale");
    await openRecipePage(page, refused, "Refused ale");
    await page.route("**/rest/v1/rpc/save_document*", (route) => route.fulfill({ json: { status: "rejected", reason: "invalid_body" } }));
    await page.locator("#recipe-name").fill("Never accepted");
    await expect(status(page)).toContainText("Couldn't save to the server");
    await deleteButton(page).click();
    await inDialog(page, "Delete").click();
    await expect(recipesHeading(page)).toBeFocused();
    expect(await deletedAt(api, "recipe", refused)).not.toBeNull();
    expect((await draftKeys(page)).filter((key) => key.endsWith(refused))).toEqual([]);

    for (const [id, name] of [
      [live, "Open ale"],
      [stale, "Offline ale"],
    ]) {
      const { data } = await api.from("recipe").select("name, deleted_at").eq("id", id).single();
      expect(data!.name).toBe(name);
      expect(data!.deleted_at).not.toBeNull();
    }
    const rejected = await api.from("client_event").select("id").in("subject_id", [live, stale]).eq("kind", "save_rejected");
    expect(rejected.data).toEqual([]);
  });
});
