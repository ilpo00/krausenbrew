import { expect, test } from "@playwright/test";

const PAGES = ["/", "/sign-in"];

test("signed-out pages show the Site navigation and the footer, not the Main navigation", async ({ page }) => {
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Site" })).toBeVisible();
    await expect(page.getByRole("contentinfo").getByRole("navigation", { name: "Footer" })).toBeVisible();
  }
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1, name: "Krausenbrew" })).toBeVisible();
});

test("Tab walks the bar and the footer in order with a visible focus ring", async ({ page }) => {
  await page.goto("/");
  const expected = [
    "Krausenbrew",
    "Starters",
    "Ingredients",
    "How it works",
    "Sign in",
    "How it's built",
    "Ingredient data and sources",
    "Sign in",
  ];
  const seen = [];
  for (let i = 0; i < expected.length; i++) {
    await page.keyboard.press("Tab");
    seen.push(
      await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        return { text: el.textContent, shadow: getComputedStyle(el).boxShadow };
      }),
    );
  }
  expect(seen.map(({ text }) => text)).toEqual(expected);
  for (const { shadow } of seen) expect(shadow).not.toBe("none");
});

test.describe("at 390 px", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("signed-out pages do not scroll horizontally", async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(path);
      const { scrollWidth, innerWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
    }
  });

  test("every bar and footer link is at least 44 px high", async ({ page }) => {
    await page.goto("/");
    const links = page.getByRole("navigation", { name: "Site" }).getByRole("link");
    const footerLinks = page.getByRole("navigation", { name: "Footer" }).getByRole("link");
    await expect(links).toHaveCount(5);
    await expect(footerLinks).toHaveCount(3);
    for (const link of [...(await links.all()), ...(await footerLinks.all())]) {
      const box = await link.boundingBox();
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
  });
});
