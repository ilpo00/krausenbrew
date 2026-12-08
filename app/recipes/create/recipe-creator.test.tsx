import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CLONE_WARNING } from "./messages";
import { CreatorForm, INITIAL_VALUES } from "./recipe-creator";

const noop = () => {};
const escape = (text: string) => renderToStaticMarkup(<>{text}</>);
const form = (patch: Partial<Parameters<typeof CreatorForm>[0]> = {}) =>
  renderToStaticMarkup(
    <CreatorForm values={INITIAL_VALUES} onChange={noop} onGenerate={noop} busy={false} off={false} message={null} {...patch} />,
  );

describe("CreatorForm", () => {
  it("shows the clone warning for a clone prompt before generating, and not for a dry stout", () => {
    expect(form({ values: { ...INITIAL_VALUES, prompt: "a Guinness clone" } })).toContain(escape(CLONE_WARNING));
    expect(form({ values: { ...INITIAL_VALUES, prompt: "a dry stout" } })).not.toContain(escape(CLONE_WARNING));
  });

  it("labels Generate as Generating… and aria-disables it while busy", () => {
    expect(form({ busy: true })).toMatch(/<button type="submit"[^>]*aria-disabled="true"[^>]*>Generating…<\/button>/);
  });

  it("shows an error message in one focusable alert", () => {
    const html = form({ message: "The draft didn't pass the checks. Try again." });
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toMatch(/<p tabindex="-1" role="alert"[^>]*>The draft didn&#x27;t pass the checks. Try again.<\/p>/);
  });
});
