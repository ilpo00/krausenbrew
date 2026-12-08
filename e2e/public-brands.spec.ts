import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const BRANDS = ["Guinness", "Punk IPA", "Grainfather"];
const CLONE_TEXT = ["Clone recipes are estimates", "Clone of"];

const startersJson = readFileSync(new URL("../packages/catalog/data/starters.json", import.meta.url), "utf8");
const slugs = (JSON.parse(startersJson) as { items: { slug: string }[] }).items.map((item) => item.slug);
const ROUTES = [
  "/",
  "/starters",
  "/sign-in",
  ...slugs.map((slug) => `/starters/${slug}`),
  "/ingredients",
  "/ingredients/hop/cascade",
  "/ingredients/fermentable/pilsner-malt",
  "/ingredients/yeast/clean-american-ale-dry",
];

test("starters.json names no brand", () => {
  for (const brand of BRANDS) expect(startersJson.toLowerCase()).not.toContain(brand.toLowerCase());
});

for (const route of ROUTES) {
  test(`${route} answers signed out with no brand and no clone note`, async ({ request }) => {
    const response = await request.get(route);
    expect(response.status()).toBe(200);
    const html = (await response.text()).toLowerCase();
    for (const text of [...BRANDS, ...CLONE_TEXT]) expect(html).not.toContain(text.toLowerCase());
  });
}
