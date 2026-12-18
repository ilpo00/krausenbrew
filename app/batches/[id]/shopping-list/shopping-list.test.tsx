import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { buildShoppingList, shoppingListText } from "../../../../lib/batch/shopping-list";
import { recipe } from "../../../../lib/batch/fixture";
import { copyText } from "./actions";
import { ShoppingListView } from "./list";
import { TEXT } from "./messages";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const list = buildShoppingList(recipe());
const html = (value = list) => renderToStaticMarkup(<ShoppingListView name="Pale ale" batchId="b1" list={value} />);

describe("ShoppingListView", () => {
  it("renders an h1, an h2 per group, the rows and a link back to the batch", () => {
    const markup = html();
    expect(markup).toMatch(/<h1[^>]*>Shopping list: Pale ale<\/h1>/);
    expect(markup.match(/<h2/g)).toHaveLength(list.length);
    for (const group of list) for (const row of group.rows) expect(markup).toContain(`${row.name}</span><span class="`);
    expect(markup).toContain('href="/batches/b1"');
  });

  it("nests additions under a hop and renders no nested list for a single addition", () => {
    const rowsOf = (hops: { label: string; amount: string }[] | undefined) =>
      html([{ title: "Hops", rows: [{ name: "Cascade", amount: "20 g", ...(hops && { additions: hops }) }] }]);
    const nested = rowsOf([{ label: "Boil 10 min", amount: "10 g" }, { label: "Dry hop", amount: "10 g" }]);
    expect(nested).toMatch(/Cascade<\/span><span[^>]*>20 g<\/span><ul[^>]*><li[^>]*><span>Boil 10 min<\/span><span[^>]*>10 g<\/span><\/li><li[^>]*><span>Dry hop<\/span>/);
    expect(rowsOf(undefined).match(/<ul/g)).toHaveLength(1);
    expect(nested.match(/<ul/g)).toHaveLength(2);
  });

  it("has a polite status region and enabled Copy and Print buttons", () => {
    const markup = html();
    expect(markup).toMatch(/<p role="status" aria-live="polite"/);
    expect(markup.match(/aria-disabled="false"/g)).toHaveLength(2);
    expect(markup).not.toContain(TEXT.emptyReason);
  });

  it("with nothing to buy shows the message, disables both buttons and says why", () => {
    const markup = html([]);
    expect(markup).toContain(TEXT.empty);
    expect(markup.match(/aria-disabled="true"/g)).toHaveLength(2);
    expect(markup).toContain(TEXT.emptyReason);
    expect(markup.match(/aria-describedby="list-reason"/g)).toHaveLength(2);
  });
});

describe("copyText", () => {
  it("writes the list text and reports Copied", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    expect(await copyText(shoppingListText(list), write)).toBe("Copied");
    expect(write).toHaveBeenCalledWith(shoppingListText(list));
  });

  it("reports a neutral failure when the clipboard rejects", async () => {
    expect(await copyText("x", () => Promise.reject(new Error("denied")))).toBe(TEXT.copyFailed);
  });
});
