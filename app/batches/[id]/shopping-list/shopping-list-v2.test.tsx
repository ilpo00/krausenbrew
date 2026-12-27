import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { recipe } from "../../../../lib/batch/fixture";
import { buildShoppingList, type ShoppingList } from "../../../../lib/batch/shopping-list";
import { buildBatchBody } from "../../../../lib/batch/snapshot";
import { EQUIPMENT, WATER } from "../../../../lib/batch/fixture";
import { ShoppingListViewV2 } from "./list-v2";
import { TEXT } from "./messages";
import ShoppingListPage from "./page";

const ui = vi.hoisted(() => ({ v2: false }));

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("../../../ui-v2", () => ({ isV2: async () => ui.v2 }));
vi.mock("../../../../lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u" } } }) } }) }));
vi.mock("../../../../lib/batch/repository", () => ({
  loadBatch: async () => ({
    status: "found",
    body: buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER }),
  }),
}));

const list: ShoppingList = [
  { title: "Fermentables", rows: [{ name: "Pale malt", amount: "5.00 kg" }] },
  {
    title: "Hops",
    rows: [{ name: "Cascade", amount: "30 g", additions: [{ label: "Boil 10 min", amount: "20 g" }, { label: "Dry hop", amount: "10 g" }] }],
  },
];
const render = (value: ShoppingList) => renderToStaticMarkup(<ShoppingListViewV2 name="Pale ale" batchId="b1" list={value} />);
const closedRows = (html: string) => [...html.matchAll(/<details(?![^>]* open)[^>]*>[\s\S]*?<\/details>/g)].map(([markup]) => markup);

describe("ShoppingListViewV2", () => {
  it("renders every name and amount of buildShoppingList", () => {
    const built = buildShoppingList(recipe());
    const html = render(built);
    expect(html).toMatch(/<h1[^>]*>Shopping list: Pale ale<\/h1>/);
    expect(html.match(/<h2/g)).toHaveLength(built.length);
    for (const row of built.flatMap((group) => group.rows)) {
      expect(html).toContain(`>${row.name}</span>`);
      expect(html).toContain(`>${row.amount}</span>`);
    }
    expect(html).toContain('href="/batches/b1"');
  });

  it("puts hop additions and the frozen note inside closed rows", () => {
    const html = render(list);
    const [hop, note] = closedRows(html);
    expect(closedRows(html)).toHaveLength(2);
    expect(hop).toMatch(/<summary[^>]*><span[^>]*>Cascade<\/span><span[^>]*>30 g<\/span>/);
    expect(hop).toContain("<span>Boil 10 min</span><span>20 g</span>");
    expect(hop).toContain("<span>Dry hop</span><span>10 g</span>");
    expect(note).toContain(TEXT.frozenNote);
    expect(html.split("Dry hop")).toHaveLength(2);
  });

  it("with nothing to buy keeps the message and the disabled Copy and Print with their reason", () => {
    const html = render([]);
    expect(html).toContain(TEXT.empty);
    expect(html).toContain(TEXT.emptyReason);
    expect(html.match(/aria-disabled="true"/g)).toHaveLength(2);
  });
});

describe("shopping list page version", () => {
  const page = async () => renderToStaticMarkup(await ShoppingListPage({ params: Promise.resolve({ id: "b1" }) }));

  it("renders v1 without the new look and v2 with it", async () => {
    ui.v2 = false;
    expect(await page()).not.toContain("<details");
    ui.v2 = true;
    expect(await page()).toContain("<details");
  });
});
