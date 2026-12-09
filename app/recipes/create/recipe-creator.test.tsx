import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import { assembleRecipe } from "../../../lib/recipe-gen/assemble";
import { validateRecipeBody } from "../../../lib/recipe/body";
import { STOUT } from "../../../lib/recipe-gen/fixtures";
import { CLONE_WARNING, PROMPT_NOTICE, bodyToSave, generateErrorMessage, type Draft } from "./messages";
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

describe("CreatorForm notice", () => {
  const NOTICE = "Your description is sent to DeepSeek, an AI model provider, to write the draft. Don't include personal details.";

  it.each([false, true])("shows the notice before the Generate button when off is %s", (off) => {
    expect(PROMPT_NOTICE).toBe(NOTICE);
    const html = form({ off });
    expect(html).toContain(escape(NOTICE));
    expect(html.indexOf(escape(NOTICE))).toBeLessThan(html.indexOf('<button type="submit"'));
  });

  it("keeps the notice outside the alert and free of buttons", () => {
    const html = form({ message: "The creator took too long to write a draft. Try again." });
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).toMatch(/<p tabindex="-1" role="alert"[^>]*>The creator took too long to write a draft. Try again.<\/p>/);
    expect(html).toMatch(/<p class="[^"]*">Your description is sent[^<]*<\/p>/);
  });

  it.each([
    ["model_timeout", "The creator took too long to write a draft. Try again."],
    ["model_failed", "The creator couldn't write a usable draft. Rephrase your description and try again."],
    ["invalid_intent", "The creator couldn't write a usable draft. Rephrase your description and try again."],
    ["not_configured", "The recipe creator is not switched on yet."],
  ])("renders the %s response as the alert", (error, text) => {
    const html = form({ message: generateErrorMessage({ error }), off: error === "not_configured" });
    expect(html).toContain(escape(text));
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    if (error === "not_configured") expect(html).toContain("disabled");
  });
});

describe("bodyToSave", () => {
  const draft = (patch: Partial<Draft> = {}): Draft => ({
    body: assembleRecipe(STOUT, PRESET, { dryHopGPerL: 1 }).body,
    numbers: null,
    findings: [],
    clone: false,
    retryCount: 0,
    rationale: STOUT.rationale,
    targets: STOUT.targets,
    cloneOf: null,
    ...patch,
  });

  it("adds the clone keys with a trimmed source to a clone draft", () => {
    const value = draft({ clone: true, cloneOf: "  Guinness Draught ", rationale: "" });
    expect(bodyToSave(value)).toEqual({ ...value.body, clone: true, cloneOf: "Guinness Draught" });
  });

  it("saves a null source for a clone draft without one", () => {
    const value = draft({ clone: true, cloneOf: null, rationale: "" });
    expect(bodyToSave(value)).toEqual({ ...value.body, clone: true, cloneOf: null });
    expect(bodyToSave(draft({ clone: true, cloneOf: "  " }))).toMatchObject({ clone: true, cloneOf: null });
  });

  it("returns the body unchanged for a draft that is not a clone", () => {
    const value = draft({ cloneOf: "Guinness Draught", rationale: "" });
    const saved = bodyToSave(value);
    expect(saved).toEqual(value.body);
    expect(saved).not.toHaveProperty("clone");
    expect(saved).not.toHaveProperty("cloneOf");
  });

  it("keeps the trimmed rationale as notes, for clones too, without changing the draft body", () => {
    const value = draft({ rationale: "  Because it is dry.  " });
    const before = structuredClone(value.body);
    expect(bodyToSave(value)).toEqual({ ...value.body, notes: "Because it is dry." });
    expect(value.body).toEqual(before);
    const clone = bodyToSave(draft({ clone: true, cloneOf: "Guinness Draught", rationale: " Why. " }));
    expect(clone).toMatchObject({ notes: "Why.", clone: true, cloneOf: "Guinness Draught" });
  });

  it("saves no notes key for a blank rationale and the result validates", () => {
    for (const rationale of ["", "   \n "]) {
      const saved = bodyToSave(draft({ rationale }));
      expect(saved).not.toHaveProperty("notes");
      expect(validateRecipeBody(saved)).toBe(true);
    }
  });
});
