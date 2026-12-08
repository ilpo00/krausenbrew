import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;

const IDS = ["og", "fg", "abv", "ibu", "ebc", "pre-boil", "post-boil", "mash", "sparge"];
const SLUG = "citra-pale-ale";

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

  test("copies the starter into a new recipe with the same numbers and records a starter_copied event", async ({ page, context }) => {
    await signIn(page, "starter-copy");
    await page.goto("/equipment");
    await expect(page.getByRole("heading", { name: "Brew Monk 30 L", level: 1 })).toBeVisible();

    await page.goto(`/starters/${SLUG}`);
    const expected: string[] = [];
    for (const id of IDS) expected.push((await page.getByTestId(`number-${id}`).textContent())!);
    expect(expected.every((text) => text !== "–")).toBe(true);

    await page.getByRole("button", { name: "Start from this" }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    const id = new URL(page.url()).pathname.split("/").pop()!;
    for (const [index, key] of IDS.entries()) await expect(page.getByTestId(`number-${key}`)).toHaveText(expected[index]);

    const api = await userClient(context);
    await expect
      .poll(
        async () => (await api.from("client_event").select("kind, subject_table, subject_id, payload").eq("kind", "starter_copied")).data,
        { timeout: 15_000 },
      )
      .toEqual([{ kind: "starter_copied", subject_table: "recipe", subject_id: id, payload: { slug: SLUG } }]);
  });
});
