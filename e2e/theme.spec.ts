import { expect, test } from "@playwright/test";

const LIGHT = "rgb(251, 247, 239)";
const DARK = "rgb(25, 26, 20)";

test("the theme follows the device until the visitor switches it, and the choice survives a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const body = page.locator("body");
  await expect(body).toHaveCSS("background-color", DARK);

  await page.getByRole("button", { name: "Switch to light theme" }).click();
  await expect(body).toHaveCSS("background-color", LIGHT);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(body).toHaveCSS("background-color", LIGHT);

  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(body).toHaveCSS("background-color", DARK);
});

test("a light device starts light and can switch to dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/starters");
  await expect(page.locator("body")).toHaveCSS("background-color", LIGHT);
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await page.goto("/ingredients");
  await expect(page.locator("body")).toHaveCSS("background-color", DARK);
});
