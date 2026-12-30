import { expect, test, type Page } from "@playwright/test";

async function setCookies(page: Page, baseURL: string, values: Record<string, string>) {
  await page.context().clearCookies();
  await page.context().addCookies(Object.entries(values).map(([name, value]) => ({ name, value, url: baseURL })));
}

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

test("with ui=2 the foam token follows the theme, and without it is unset", async ({ page, baseURL }) => {
  const cases = [
    { scheme: "light", cookies: { ui: "2" }, foam: "#fbf7ef" },
    { scheme: "dark", cookies: { ui: "2" }, foam: "#1a1610" },
    { scheme: "light", cookies: { ui: "2", theme: "dark" }, foam: "#1a1610" },
    { scheme: "dark", cookies: { ui: "2", theme: "light" }, foam: "#fbf7ef" },
    { scheme: "light", cookies: {}, foam: "" },
    { scheme: "dark", cookies: {}, foam: "" },
  ] as const;
  for (const { scheme, cookies, foam } of cases) {
    await page.emulateMedia({ colorScheme: scheme });
    await setCookies(page, baseURL!, cookies);
    await page.goto("/");
    const value = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--v2-foam").trim());
    const long = value.replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3");
    expect(long, `${scheme} ${JSON.stringify(cookies)}`).toBe(foam);
  }
});

test("ui=2 leaves the body font and colours as they are", async ({ page, baseURL }) => {
  const bodyStyle = async (cookies: Record<string, string>) => {
    await setCookies(page, baseURL!, cookies);
    await page.goto("/");
    return page.evaluate(() => {
      const { fontFamily, color, backgroundColor } = getComputedStyle(document.body);
      return { fontFamily, color, backgroundColor };
    });
  };
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    expect(await bodyStyle({ ui: "2" })).toEqual(await bodyStyle({}));
  }
});

for (const width of [360, 390]) {
  test(`with ui=2 the footer fits ${width} px with 44 px targets`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 844 });
    await setCookies(page, baseURL!, { ui: "2" });
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    await expect(footer).toHaveCSS("background-color", "rgb(251, 247, 239)");
    const targets = await footer.locator("a, label").all();
    expect(targets).toHaveLength(4);
    for (const target of targets) {
      const box = (await target.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
  });
}

test("with ui=2 Tab leaves main for the footer links and New look, each with a focus ring", async ({ page, baseURL }) => {
  await setCookies(page, baseURL!, { ui: "2" });
  await page.goto("/");
  await page.locator("main").locator("a[href], button, input, summary").filter({ visible: true }).last().focus();
  const footer = page.getByRole("contentinfo");
  const stops = [
    footer.getByRole("link", { name: "How it's built" }),
    footer.getByRole("link", { name: "Ingredient data and sources" }),
    footer.getByRole("link", { name: "Sign in" }),
    footer.getByRole("checkbox", { name: "New look" }),
  ];
  for (const stop of stops) {
    await page.keyboard.press("Tab");
    await expect(stop).toBeFocused();
    await expect(stop).toHaveCSS("outline-style", "solid");
  }
});
