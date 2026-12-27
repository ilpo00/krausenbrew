import { expect, test } from "@playwright/test";
import { isNewLook } from "./editing";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const mailpit = process.env.SUPABASE_MAILPIT_URL;
const googleClientId = process.env.SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID;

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

test.describe("email code", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!mailpit, "SUPABASE_MAILPIT_URL is not set");

  test("signs in with a 6-digit code and signs out", async ({ page }) => {
    const address = `brewer-${Date.now()}@example.com`;
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(address);
    await page.getByRole("button", { name: "Email me a code" }).click();
    await expect(page.getByText("We sent a 6-digit code")).toBeVisible();

    await page.getByLabel("6-digit code").fill("000000");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("That code didn't match. Check the latest email.")).toBeVisible();

    await page.getByLabel("6-digit code").fill(await readCode(address));
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(page.getByRole("heading", { name: "Your recipes" })).toBeVisible();

    if (isNewLook()) await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("link", { name: "Account" }).click();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await page.goto("/recipes");
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test.describe("ignores an off-site next and lands on /recipes", () => {
    for (const next of ["//example.com", "https%3A%2F%2Fexample.com"]) {
      test(`next=${next}`, async ({ page, baseURL }) => {
        const address = `next-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
        await page.goto(`/sign-in?next=${next}`);
        await page.getByLabel("Email").fill(address);
        await page.getByRole("button", { name: "Email me a code" }).click();
        await page.getByLabel("6-digit code").fill(await readCode(address));
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await expect(page).toHaveURL(`${baseURL}/recipes`);
        await expect(page.getByRole("heading", { name: "Your recipes" })).toBeVisible();
      });
    }
  });
});

test.describe("google", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");
  test.skip(!googleClientId, "SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID is not set");

  test("redirects to the Google authorize URL", async ({ page, baseURL }) => {
    await page.route("https://accounts.google.com/**", (route) => route.fulfill({ status: 200, body: "google" }));
    const authorize = page.waitForRequest((request) => request.url().includes("/auth/v1/authorize"));
    await page.goto("/sign-in");
    await page.getByRole("button", { name: "Continue with Google" }).click();

    const redirectTo = new URL((await authorize).url()).searchParams.get("redirect_to");
    expect(redirectTo).toBe(`${baseURL}/auth/callback`);

    await page.waitForURL(/accounts\.google\.com/);
    expect(new URL(page.url()).searchParams.get("client_id")).toBe(googleClientId);
  });

  test("keeps redirect_to on /auth/callback and carries next in the kb_next cookie", async ({ page, context, baseURL }) => {
    await page.route("https://accounts.google.com/**", (route) => route.fulfill({ status: 200, body: "google" }));
    const authorize = page.waitForRequest((request) => request.url().includes("/auth/v1/authorize"));
    await page.goto("/sign-in?next=/starters/citra-pale-ale?start=1");
    await page.getByRole("button", { name: "Continue with Google" }).click();

    expect(new URL((await authorize).url()).searchParams.get("redirect_to")).toBe(`${baseURL}/auth/callback`);
    const cookie = (await context.cookies()).find((item) => item.name === "kb_next");
    expect(cookie).toMatchObject({ path: "/auth/callback", value: "%2Fstarters%2Fcitra-pale-ale%3Fstart%3D1", sameSite: "Lax" });
  });
});

test.describe("focus", () => {
  test.skip(!url || !anonKey, "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are not set");

  test("returns to the code field after a wrong code and after a new code", async ({ page }) => {
    await page.route("**/auth/v1/otp*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
    await page.route("**/auth/v1/verify", (route) =>
      route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" }),
      }),
    );
    await page.clock.install();
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill("brewer@example.com");
    await page.getByRole("button", { name: "Email me a code" }).click();
    const codeField = page.getByLabel("6-digit code");
    await expect(codeField).toBeFocused();

    await codeField.fill("123456");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("That code didn't match. Check the latest email.")).toBeVisible();
    await expect(codeField).toBeFocused();
    await expect(codeField).toHaveValue("123456");

    await page.clock.fastForward(31_000);
    await page.getByRole("button", { name: "Send a new code" }).click();
    await expect(page.getByText("We sent a new code.")).toBeVisible();
    await expect(codeField).toBeFocused();
  });

  test("stays on the field after a rate-limited send and resend", async ({ page }) => {
    let limited = true;
    await page.route("**/auth/v1/otp*", (route) =>
      limited
        ? route.fulfill({
            status: 429,
            contentType: "application/json",
            body: JSON.stringify({ code: 429, error_code: "over_email_send_rate_limit", msg: "email rate limit exceeded" }),
          })
        : route.fulfill({ status: 200, contentType: "application/json", body: "{}" }),
    );
    await page.clock.install();
    await page.goto("/sign-in");
    const emailField = page.getByLabel("Email");
    await emailField.fill("brewer@example.com");
    await page.getByRole("button", { name: "Email me a code" }).click();
    await expect(page.getByText("Wait a minute, then ask for a new code.")).toBeVisible();
    await expect(emailField).toBeFocused();

    limited = false;
    await page.getByRole("button", { name: "Email me a code" }).click();
    const codeField = page.getByLabel("6-digit code");
    await expect(codeField).toBeFocused();

    limited = true;
    await page.clock.fastForward(31_000);
    await page.getByRole("button", { name: "Send a new code" }).click();
    await expect(page.getByText("Wait a minute, then ask for a new code.")).toBeVisible();
    await expect(codeField).toBeFocused();
  });
});
