import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import { assembleRecipe } from "../../../lib/recipe-gen/assemble";
import { validateRecipeBody } from "../../../lib/recipe/body";
import { BASIC_IPA, FIXTURES, STOUT } from "../../../lib/recipe-gen/fixtures";
import { createGenerateHandler } from "../../../lib/recipe-gen/handler";
import { FakeModel } from "../../../lib/recipe-gen/model";
import { SHORTCUTS } from "../../../lib/recipe-gen/selections";
import { CLONE_WARNING, PROMPT_NOTICE, bodyToSave, generateErrorMessage, type Draft } from "./messages";
import { CreatorForm, INITIAL_VALUES, requestBody, type FormValues } from "./recipe-creator";

vi.mock("../../../lib/equipment/repository", async () => ({
  loadOrCreateProfile: async () => ({ body: (await import("../../../lib/equipment/preset")).PRESET }),
}));
vi.mock("../../../lib/library/repository", () => ({ listOwn: async () => ({ ingredients: [], styles: [] }) }));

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

const formFor = (values: Partial<FormValues>, patch: Partial<Parameters<typeof CreatorForm>[0]> = {}) =>
  form({ values: { ...INITIAL_VALUES, ...values }, ...patch });
const controls = (html: string) => html.match(/<(input|select|textarea)[^>]*>/g) ?? [];
const control = (html: string, id: string) => controls(html).find((tag) => tag.includes(`id="${id}"`)) ?? "";
const shortcuts = (html: string) => html.match(/<button type="button"[^>]*aria-pressed[^>]*>[^<]*/g) ?? [];

describe("CreatorForm selections", () => {
  it("starts with the prompt, six shortcuts, no selections and every numeric field in a closed Advanced", () => {
    const html = form();
    expect(control(html, "creator-prompt")).not.toBe("");
    expect(shortcuts(html).map((tag) => tag.replace(/.*>/, ""))).toEqual(["Pale ale", "IPA", "Hazy IPA", "Lager", "Stout", "Wheat beer"]);
    expect(html).not.toContain("<fieldset");
    expect(html).toMatch(/<details(?![^>]* open)[^>]*><summary>Advanced<\/summary>/);
    const outside = html.replace(/<details[\s\S]*<\/details>/, "");
    expect(html.match(/type="number"/g)).toHaveLength(2);
    expect(outside).not.toContain('type="number"');
    expect(outside).not.toContain("<select");
  });

  it("renders one labelled radio group per selection with its default checked for a basic IPA", () => {
    const groups = formFor({ prompt: "a basic IPA" }).match(/<fieldset[\s\S]*?<\/fieldset>/g) ?? [];
    const read = groups.map((group) => ({
      legend: group.match(/<legend[^>]*>([^<]*)/)?.[1],
      options: [...group.matchAll(/<label[^>]*><input type="radio"[^>]*\/>([^<]*)<\/label>/g)].map((match) => match[1]),
      checked: group.match(/<input[^>]*checked=""[^>]*\/>([^<]*)/)?.[1],
    }));
    expect(read).toEqual([
      { legend: "Dry hop", options: ["In", "Out"], checked: "In" },
      { legend: "Strength", options: ["Lighter", "Typical", "Stronger"], checked: "Typical" },
      { legend: "Bitterness", options: ["Softer", "Typical", "Firmer"], checked: "Typical" },
    ]);
    expect(groups[0]).toContain("Hops added during fermentation for more aroma.");
  });

  it("shows the shortcuts for a blank box or an exact shortcut text only, with the chosen one pressed", () => {
    expect(shortcuts(formFor({ prompt: "  " }))).toHaveLength(6);
    for (const { label, text } of SHORTCUTS) {
      const pressed = shortcuts(formFor({ prompt: text })).filter((tag) => tag.includes('aria-pressed="true"'));
      expect(pressed.map((tag) => tag.replace(/.*>/, ""))).toEqual([label]);
    }
    for (const prompt of ["a basic IPA", "an IPA ", "a"]) expect(shortcuts(formFor({ prompt }))).toEqual([]);
  });

  it("disables the dry-hop style and rate with the reason while dry hop is out", () => {
    const html = formFor({ prompt: "an IPA", choices: { dryHop: "out" } });
    for (const id of ["creator-family", "creator-rate"]) {
      expect(control(html, id)).toContain('disabled=""');
      expect(control(html, id)).toContain("creator-dry-hop-unused");
    }
    expect(html).toContain('<p id="creator-dry-hop-unused"');
    expect(html).toContain("Not used: dry hop is out.");
    expect(control(html, "creator-boil")).not.toContain("disabled");
    const lager = formFor({ prompt: "a lager", choices: { dryHop: "out" } });
    expect(lager).not.toContain("Not used: dry hop is out.");
    expect(control(lager, "creator-rate")).not.toContain("disabled");
  });

  it("disables every shortcut, radio and Advanced field when switched off", () => {
    const html = formFor({ prompt: "an IPA" }, { off: true });
    expect(shortcuts(html)).toHaveLength(6);
    expect(controls(html).filter((tag) => tag.includes('type="radio"'))).toHaveLength(8);
    for (const tag of [...shortcuts(html), ...controls(html)]) expect(tag).toContain('disabled=""');
  });

  it("follows the named beer's dry-hop family until the brewer edits it", () => {
    const rate = (values: Partial<FormValues>) => control(formFor(values), "creator-rate").match(/value="([^"]*)"/)?.[1];
    expect(rate({ prompt: "a hazy IPA" })).toBe("12");
    expect(rate({ prompt: "a lager" })).toBe("1");
    expect(rate({ prompt: "a stout", dryHop: { family: "hazy-ipa", rate: "7" } })).toBe("7");
  });
});

describe("requestBody", () => {
  const body = (values: Partial<FormValues>) => requestBody({ ...INITIAL_VALUES, ...values });

  it("sends only shown selections and never Typical", () => {
    const choices = { dryHop: "out", strength: "typical", bitterness: "firmer", body: "fuller" };
    expect(body({ prompt: "an IPA", choices }).selections).toEqual({ dryHop: "out", bitterness: "firmer" });
    expect(body({ prompt: "a stout", choices }).selections).toEqual({ body: "fuller" });
    expect(body({ prompt: "a stout" })).not.toHaveProperty("selections");
  });

  it("sends a valid default rate while dry hop is out, whatever was typed", () => {
    const dryHop = { family: "hazy-ipa", rate: "99" };
    expect(body({ prompt: "an IPA", dryHop, choices: { dryHop: "out" } }).dryHopGPerL).toBe(12);
    expect(body({ prompt: "an IPA", dryHop: { family: "hazy-ipa", rate: "9" } }).dryHopGPerL).toBe(9);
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
    description: STOUT.description,
    rationale: STOUT.rationale,
    targets: STOUT.targets,
    cloneOf: null,
    ...patch,
  });

  it("saves the shortened rationale of a generated draft as notes", async () => {
    const supabase = {
      auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
      rpc: async (name: string) => ({ data: name === "reserve_generation" ? "slot-1" : true, error: null }),
    };
    const handler = createGenerateHandler({
      createClient: async () => supabase as never,
      selectModel: () => ({ status: "ready", provider: "fake", model: new FakeModel(FIXTURES) }),
    });
    const response = await handler(
      new Request("http://localhost/api/recipes/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(requestBody({ ...INITIAL_VALUES, prompt: "a basic IPA" })),
      }),
    );
    const notes = bodyToSave((await response.json()) as Draft).notes!;
    expect(BASIC_IPA.rationale.length).toBeGreaterThan(400);
    expect(notes.length).toBeLessThanOrEqual(400);
    expect(notes).toMatch(/grapefruit and flowers\.$/);
    expect(BASIC_IPA.rationale.startsWith(notes)).toBe(true);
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
