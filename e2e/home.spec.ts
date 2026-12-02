import { expect, test } from "@playwright/test";

test("home page renders with the brew-calc package compiled in", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Krausenbrew");
  await expect(page.getByRole("heading", { level: 1, name: "Krausenbrew" })).toBeVisible();
  await expect(page.locator("main")).toHaveAttribute("data-engine-version", "0.0.0");
});
