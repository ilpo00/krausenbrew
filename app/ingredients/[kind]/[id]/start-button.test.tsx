import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { START_FAILED, StartIngredientButtonView } from "./start-button";

const noop = () => {};

describe("Start a recipe with this button", () => {
  it("renders one focusable alert with the retry text when starting failed", () => {
    const html = renderToStaticMarkup(<StartIngredientButtonView busy={false} failed onStart={noop} />);
    expect(START_FAILED).toBe("Couldn't start a recipe with this ingredient. Give it another go.");
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toMatch(/<p tabindex="-1" role="alert"[^>]*>Couldn&#x27;t start a recipe with this ingredient. Give it another go.<\/p>/);
    expect(html).not.toContain("aria-disabled");
  });

  it("is aria-disabled while busy and shows no alert", () => {
    const html = renderToStaticMarkup(<StartIngredientButtonView busy failed={false} onStart={noop} />);
    expect(html).toMatch(/<button type="button"[^>]*aria-disabled="true"[^>]*>Start a recipe with this<\/button>/);
    expect(html).not.toContain('role="alert"');
  });

  it("renders the label it is given, and Start a recipe with this without one", () => {
    expect(renderToStaticMarkup(<StartIngredientButtonView busy={false} failed={false} onStart={noop} />)).toMatch(
      /<button type="button"[^>]*>Start a recipe with this<\/button>/,
    );
    expect(renderToStaticMarkup(<StartIngredientButtonView busy={false} failed={false} onStart={noop} label="Start a recipe with Citra" />)).toMatch(
      /<button type="button"[^>]*>Start a recipe with Citra<\/button>/,
    );
  });
});
