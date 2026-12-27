import { expect, test } from "@playwright/test";

test("the footer New look switch sets data-ui in the HTML and survives a reload", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const html = page.locator("html");
  const newLook = page.getByRole("contentinfo").getByRole("checkbox", { name: "New look" });
  await expect(html).toHaveAttribute("data-ui", "1");
  await expect(newLook).not.toBeChecked();

  await newLook.check();
  await expect(html).toHaveAttribute("data-ui", "2");
  await expect(newLook).toBeFocused();

  const on = await page.reload();
  expect(await on!.text()).toContain('data-ui="2"');
  await expect(newLook).toBeChecked();

  await page.waitForLoadState("networkidle");
  await newLook.uncheck();
  await expect(html).toHaveAttribute("data-ui", "1");
  const off = await page.reload();
  expect(await off!.text()).toContain('data-ui="1"');
  await expect(newLook).not.toBeChecked();
});

test("at 390 px the switch is a 44 px row with a focus ring and no horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Sign in" }).focus();
  await page.keyboard.press("Tab");
  const newLook = page.getByRole("checkbox", { name: "New look" });
  await expect(newLook).toBeFocused();
  await expect(newLook).not.toHaveCSS("box-shadow", "none");
  const row = page.locator("footer label").filter({ hasText: "New look" });
  expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
});
