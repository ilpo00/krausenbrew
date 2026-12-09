import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LazyStartButton } from "./start-button-lazy";

describe("lazy Start from this button", () => {
  it("renders an aria-disabled button with the label until the handler chunk has loaded", () => {
    const html = renderToStaticMarkup(<LazyStartButton userId="u" starter={{} as never} />);
    expect(html).toMatch(/<button type="button"[^>]*aria-disabled="true"[^>]*>Start from this<\/button>/);
  });
});
