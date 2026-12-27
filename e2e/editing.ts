import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";

export const isNewLook = () => test.info().project.name === "chromium-new-look";

// The brew day has its own new-look page; these specs check v1's.
export async function setLook(context: BrowserContext, ui: "1" | "2") {
  if (isNewLook()) await context.addCookies([{ name: "ui", value: ui, domain: "localhost", path: "/" }]);
}

export async function enterEditing(page: Page) {
  if (!isNewLook()) return;
  const done = page.getByRole("button", { name: "Done editing" });
  await expect(async () => {
    if (!(await done.isVisible())) await page.getByRole("button", { name: "Edit", exact: true }).press("Enter", { timeout: 1_000 });
    await expect(done).toBeVisible({ timeout: 1_000 });
  }).toPass();
}

export async function openRow(page: Page, title: string) {
  if (!isNewLook()) return;
  const row = page.locator("details").filter({ has: page.locator("summary", { hasText: title }) });
  if ((await row.getAttribute("open")) === null) await row.locator("summary").click();
}

export const lineById = (page: Page, id: string) => page.locator(`li[data-line-id="${id}"]`);

export const lineNamed = (page: Page, name: string) =>
  page.locator("li[data-line-id]").filter({ has: page.locator("strong").getByText(name, { exact: true }) });

export async function openLine(line: Locator) {
  if (!isNewLook()) return;
  await expect(line).toBeVisible();
  const toggle = line.locator('button[id$="-toggle"]');
  if ((await toggle.count()) > 0 && (await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
}

export async function lineAction(line: Locator, name: string | RegExp): Promise<Locator> {
  if (!isNewLook()) return line.getByRole("button", { name });
  await openLine(line);
  const more = line.locator('button[id$="-more"]');
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
  return line.getByRole("menuitem", { name });
}

export const afterPanelId = (lineId: string, action: "substitute" | "pack-fit") => `#${lineId}-${isNewLook() ? "more" : action}`;

// The new look's batch page keeps these in closed rows, which a reload closes again.
export async function openBatchRows(page: Page) {
  for (const title of ["Links", "Status", "Numbers", "Readings", "Notes"]) await openRow(page, title);
}
