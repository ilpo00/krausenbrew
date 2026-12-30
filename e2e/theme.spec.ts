import { expect, test, type Page } from "@playwright/test";
import { isNewLook } from "./editing";

const LIGHT = "rgb(251, 247, 239)";
const DARK = "rgb(25, 26, 20)";

// v2 paints its foam on the bar, not on body, and keeps the switch in the menu.
const ground = (page: Page) => (isNewLook() ? page.getByRole("navigation", { name: "Site" }) : page.locator("body"));
const colour = (theme: "light" | "dark") =>
  isNewLook() ? { light: "rgb(251, 247, 239)", dark: "rgb(26, 22, 16)" }[theme] : { light: LIGHT, dark: DARK }[theme];

async function switchTo(page: Page, theme: "light" | "dark") {
  if (isNewLook()) await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("button", { name: `Switch to ${theme} theme` }).click();
}

test("the theme follows the device until the visitor switches it, and the choice survives a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  await expect(ground(page)).toHaveCSS("background-color", colour("dark"));

  await switchTo(page, "light");
  await expect(ground(page)).toHaveCSS("background-color", colour("light"));

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(ground(page)).toHaveCSS("background-color", colour("light"));

  await switchTo(page, "dark");
  await expect(ground(page)).toHaveCSS("background-color", colour("dark"));
});

test("a light device starts light and can switch to dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/starters");
  await expect(ground(page)).toHaveCSS("background-color", colour("light"));
  await switchTo(page, "dark");
  await page.goto("/ingredients");
  await expect(ground(page)).toHaveCSS("background-color", colour("dark"));
});
