import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LazyStartIngredientButton } from "./start-button-lazy";

describe("lazy Start a recipe with this button", () => {
  it("renders an aria-disabled button with the label until the handler chunk has loaded", () => {
    const html = renderToStaticMarkup(<LazyStartIngredientButton userId="u" item={{} as never} />);
    expect(html).toMatch(/<button type="button"[^>]*aria-disabled="true"[^>]*>Start a recipe with this<\/button>/);
  });
});
