import { expect, test } from "@playwright/test";

const connected = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

test("sign-in has no Sign in with Apple", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByRole("button", { name: /apple/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /apple/i })).toHaveCount(0);
  expect(await page.locator("body").innerText()).not.toMatch(/apple/i);
});

test("sign-in shows the not-connected state without Supabase env vars", async ({ page }) => {
  test.skip(connected, "Supabase env vars are set; the connected specs cover this page");
  await page.goto("/sign-in");
  await expect(page.getByText("Sign-in isn't set up on this site yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeDisabled();
});

test("sign-in offers only Google by default and fits 390 px", async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_EMAIL_SIGN_IN === "1", "Email sign-in is switched on; the Supabase specs cover it");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sign-in");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Email me a code" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("recipes redirects to sign-in without a session", async ({ page }) => {
  await page.goto("/recipes");
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("the callback without a code goes back to sign-in with a message", async ({ page }) => {
  await page.goto("/auth/callback");
  await expect(page).toHaveURL(/\/sign-in\?error=auth$/);
  await expect(page.getByText("Couldn't reach sign-in. Try again.")).toBeVisible();
});
