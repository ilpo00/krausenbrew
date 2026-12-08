import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { START_FAILED, StartButtonView } from "./start-button";

const noop = () => {};

describe("Start from this button", () => {
  it("renders one focusable alert with the retry text when the copy failed", () => {
    const html = renderToStaticMarkup(<StartButtonView busy={false} failed onStart={noop} />);
    expect(START_FAILED).toBe("Couldn't start a recipe from this starter. Give it another go.");
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toMatch(/<p tabindex="-1" role="alert"[^>]*>Couldn&#x27;t start a recipe from this starter. Give it another go.<\/p>/);
    expect(html).not.toContain("aria-disabled");
  });

  it("is aria-disabled while busy and shows no alert", () => {
    const html = renderToStaticMarkup(<StartButtonView busy failed={false} onStart={noop} />);
    expect(html).toMatch(/<button type="button"[^>]*aria-disabled="true"[^>]*>Start from this<\/button>/);
    expect(html).not.toContain('role="alert"');
  });
});
