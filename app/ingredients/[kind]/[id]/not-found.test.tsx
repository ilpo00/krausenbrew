import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import IngredientNotFound from "./not-found";

describe("ingredient not found", () => {
  it("renders one h1 and links to all ingredients and the starter recipes", () => {
    const html = renderToStaticMarkup(<IngredientNotFound />);
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>We couldn&#x27;t find this ingredient<\/h1>/);
    expect(html).toMatch(/<a href="\/ingredients">All ingredients<\/a>/);
    expect(html).toMatch(/<a href="\/starters">Starter recipes<\/a>/);
  });
});
