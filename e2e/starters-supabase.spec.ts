import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { enterEditing } from "./editing";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

const IDS = ["og", "fg", "abv", "ibu", "ebc", "pre-boil", "post-boil", "mash", "sparge"];
const SLUG = "citra-pale-ale";
const RECIPE_URL = /\/recipes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const START_FAILED = "Couldn't start a recipe from this starter. Give it another go.";

async function messageIds(address: string): Promise<string[]> {
  const list = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
  const { messages } = (await list.json()) as { messages: { ID: string }[] };
  return messages.map((message) => message.ID);
}

async function readCode(address: string, seen: string[], totalMs = 45_000): Promise<string> {
  const deadline = Date.now() + totalMs;
  let delay = 250;
  while (Date.now() < deadline) {
    const id = (await messageIds(address)).find((candidate) => !seen.includes(candidate));
    if (id) {
      const message = await fetch(`${mailpit}/api/v1/message/${id}`);
      const { Text } = (await message.json()) as { Text: string };
      const match = Text.match(/\b(\d{6})\b/);
      if (match) return match[1];
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(delay, Math.max(0, deadline - Date.now()))));
    delay = Math.min(delay * 2, 2000);
  }
  throw new Error(`No sign-in code arrived for ${address} in the Mailpit mailbox at ${mailpit} within ${totalMs} ms`);
}

const newAddress = (tag: string) => `${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

async function sendCodeAndVerify(page: Page, address: string) {
  const seen = await messageIds(address);
  await page.getByLabel("Email").fill(address);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await page.getByLabel("6-digit code").fill(await readCode(address, seen));
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function signIn(page: Page, address: string) {
  await page.goto("/sign-in");
  await sendCodeAndVerify(page, address);
  await expect(page).toHaveURL(/\/recipes$/);
}

async function userClient(context: BrowserContext) {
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

test.describe("Start from this", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("readCode names the address and the Mailpit URL when no code arrives", async () => {
    const address = newAddress("no-code");
    const started = Date.now();
    const failure = await readCode(address, [], 1500).catch((error: Error) => error);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toContain(address);
    expect((failure as Error).message).toContain(mailpit!);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  test("copies the starter into a new recipe with the same numbers and records a starter_copied event", async ({ page, context }) => {
    await signIn(page, newAddress("starter-copy"));

    await page.goto(`/starters/${SLUG}`);
    const expected: string[] = [];
    for (const id of IDS) expected.push((await page.getByTestId(`number-${id}`).textContent())!);
    expect(expected.every((text) => text !== "–")).toBe(true);

    await page.getByRole("button", { name: "Start from this" }).click();
    await expect(page).toHaveURL(RECIPE_URL);
    const id = new URL(page.url()).pathname.split("/").pop()!;
    for (const [index, key] of IDS.entries()) await expect(page.getByTestId(`number-${key}`)).toHaveText(expected[index]);
    await enterEditing(page);
    const fermentation = page.locator('section[aria-labelledby="fermentation-title"]');
    for (const name of ["Primary", "Warm finish"]) await expect(fermentation.getByText(name, { exact: true })).toBeVisible();

    const api = await userClient(context);
    for (const key of ["og", "ibu", "ebc"]) await expect(page.getByTestId(`number-${key}`)).not.toHaveText("–");
    await expect(page.getByText("Set up your equipment to see the numbers.")).toHaveCount(0);
    expect((await api.from("equipment_profile").select("name")).data).toEqual([{ name: "Brew Monk 30 L" }]);
    await expect
      .poll(
        async () => (await api.from("client_event").select("kind, subject_table, subject_id, payload").eq("kind", "starter_copied")).data,
        { timeout: 15_000 },
      )
      .toEqual([{ kind: "starter_copied", subject_table: "recipe", subject_id: id, payload: { slug: SLUG } }]);
  });

  test("a visitor who signs in from the starter page lands on one new recipe from it", async ({ page, context, baseURL }) => {
    const address = newAddress("starter-next");
    await signIn(page, address);
    await page.goto("/equipment");
    await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();
    await context.clearCookies();
    await page.waitForTimeout(1100);

    await page.goto(`/starters/${SLUG}`);
    const expected: string[] = [];
    for (const id of IDS) expected.push((await page.getByTestId(`number-${id}`).textContent())!);
    await page.getByRole("link", { name: "Sign in to start from this" }).click();
    await expect(page).toHaveURL(/\/sign-in\?next=/);
    await sendCodeAndVerify(page, address);

    await expect(page).toHaveURL(RECIPE_URL);
    const id = new URL(page.url()).pathname.split("/").pop()!;
    for (const [index, key] of IDS.entries()) await expect(page.getByTestId(`number-${key}`)).toHaveText(expected[index]);

    const api = await userClient(context);
    const recipes = async () => (await api.from("recipe").select("id")).data;
    const events = async () => (await api.from("client_event").select("subject_id").eq("kind", "starter_copied")).data;
    await expect.poll(recipes, { timeout: 15_000 }).toEqual([{ id }]);
    await expect.poll(events, { timeout: 15_000 }).toEqual([{ subject_id: id }]);

    await page.reload();
    await expect(page.getByTestId("number-og")).toHaveText(expected[0]);
    await page.goto(`/starters/${SLUG}`);
    await expect(page.getByRole("button", { name: "Start from this" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(page.url()).toBe(`${baseURL}/starters/${SLUG}`);
    expect(await recipes()).toEqual([{ id }]);
    expect(await events()).toEqual([{ subject_id: id }]);
  });

  test("a failed start from the marker shows one focused alert, drops the marker and does not copy on reload", async ({ page, context, baseURL }) => {
    await signIn(page, newAddress("starter-fail"));
    await page.addInitScript(() => {
      if (!location.pathname.startsWith("/starters/") || sessionStorage.getItem("forced-start-failure")) return;
      const randomUUID = crypto.randomUUID.bind(crypto);
      crypto.randomUUID = (() => {
        if (sessionStorage.getItem("forced-start-failure")) return randomUUID();
        sessionStorage.setItem("forced-start-failure", "1");
        throw new Error("forced start failure");
      }) as typeof crypto.randomUUID;
    });

    await page.goto(`/starters/${SLUG}?start=1`);
    const alert = page.locator("main").getByRole("alert");
    await expect(alert).toHaveText(START_FAILED);
    await expect(alert).toBeFocused();
    await expect(page).toHaveURL(`${baseURL}/starters/${SLUG}`);

    await page.reload();
    await expect(page.getByRole("button", { name: "Start from this" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(page.url()).toBe(`${baseURL}/starters/${SLUG}`);
    const api = await userClient(context);
    expect((await api.from("recipe").select("id")).data).toEqual([]);
  });
});
