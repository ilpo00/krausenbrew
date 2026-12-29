import { ebcToSrm } from "@krausenbrew/brew-calc";
import { starters } from "@krausenbrew/catalog";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BatchBody } from "../../../../lib/batch/body";
import { generateSteps } from "../../../../lib/batch/brew-day";
import { stepCopy } from "../../../../lib/batch/brew-day-copy";
import { EQUIPMENT, WATER, recipe } from "../../../../lib/batch/fixture";
import { LOCK_TEXT, LockNotice } from "../../../../lib/batch/lock-notice";
import { buildBatchBody } from "../../../../lib/batch/snapshot";
import { starterToBody } from "../../../../lib/recipe/starter";
import { beerColour } from "../../../../lib/recipe/workbench";
import { TEXT } from "./messages";
import { StepByStep } from "./step-by-step";
import { StepView } from "./step-view";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const base = recipe();
const BODY = buildBatchBody({
  recipeId: "r1",
  recipe: {
    ...base,
    water: { ...base.water, mashSalts: { ...base.water.mashSalts, gypsum: 3 } },
    fermentables: [...base.fermentables, { ...base.fermentables[0], id: "late", name: "Lactose", use: "late", massKg: 0.3 }],
    hops: [...base.hops, { ...base.hops[0], id: "dry", use: "dryHop", massG: 40 }],
    misc: [{ id: "moss", name: "Irish moss", amount: 1, unit: "g", stage: "boil", timeMin: 15, notes: "Crush it first" }],
    fermentationSteps: [{ id: "p", name: "Primary", temperatureC: 18, days: 10 }],
  },
  equipment: EQUIPMENT,
  waterProfiles: WATER,
})!;
const STEPS = generateSteps(BODY.recipe_snapshot.recipe, BODY.calc_snapshot);
const IDS = STEPS.map((step) => step.id);

const decode = (html: string) => html.replaceAll("&#x27;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
const text = (html: string) => decode(html.replace(/<[^>]+>/g, "\n"));
const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

const shared = { batchId: "b1", writable: true, view: { text: "Saved", signIn: false }, localStoreFailed: false, lockNotice: null };

const open = (ticked: string[], body: BatchBody = BODY) =>
  renderToStaticMarkup(<StepByStep {...shared} body={{ ...body, ticked }} headingRef={{ current: null }} onToggle={() => undefined} onGrainTemperature={() => undefined} onChangeBody={() => undefined} />);
const openAt = (id: string) => open(IDS.filter((other) => other !== id));

function view(props: Partial<ComponentProps<typeof StepView>> = {}) {
  const noop = () => undefined;
  return renderToStaticMarkup(
    <StepView
      {...shared}
      body={BODY}
      steps={STEPS}
      currentId="sparge"
      canUndo
      listOpen={false}
      onToggleList={noop}
      onChoose={noop}
      onDone={noop}
      onNotDone={noop}
      onUndo={noop}
      onChangeBody={noop}
      onGrainTemperature={noop}
      {...props}
    />,
  );
}

const buttons = (html: string) =>
  [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attributes, content]) => ({ attributes, label: text(content).replace(/\s+/g, " ").trim() }));

describe("v2 step view", () => {
  it("shows the title, position, amounts, details and help of every step", () => {
    STEPS.forEach((step, index) => {
      const html = openAt(step.id);
      const copy = stepCopy(step.id, BODY.recipe_snapshot.recipe)!;
      expect(html.match(/<h1/g)).toHaveLength(1);
      expect(decode(html)).toMatch(new RegExp(`<h1[^>]*>${copy.title}</h1>`));
      expect(html).toContain(`aria-label="Step ${index + 1} of ${STEPS.length}, all steps"`);
      expect(text(html)).toContain(`${index + 1} of ${STEPS.length}`);
      expect(text(html).split("\n").filter((line) => line === step.title)).toHaveLength(step.caption ? 0 : 1);
      for (const detail of step.details) expect(text(html)).toContain(detail);
      expect(text(html)).toContain(copy.help);
      for (const line of copy.how) expect(text(html)).toContain(line);
      expect(html).toMatch(/<details[^>]*><summary>Show me how/);
      expect(html).not.toContain("<details open");
      expect(count(html, "#readings-title")).toBe(["pre-boil", "record-og"].includes(step.id) ? 1 : 0);
    });
  });

  it("uses the step's own title when there is no copy for it", () => {
    const html = view({ steps: [{ id: "unknown", title: "Do a new thing", details: [] }], currentId: "unknown" });
    expect(html).toMatch(/<h1[^>]*>Do a new thing<\/h1>/);
    expect(count(text(html), "Do a new thing")).toBe(1);
    expect(html).not.toContain("<details");
  });

  it("shows the big figure exactly when the step has an amount", () => {
    for (const step of STEPS) {
      const figure = openAt(step.id).match(/<p[^>]*data-testid="step-amount">(.*?)<\/p>/);
      expect(figure?.[1].replace(/<[^>]+>/g, "")).toBe(step.amount);
    }
    expect(STEPS.some((step) => step.amount === undefined)).toBe(true);
  });

  it("lists every step in order and names the ticked and current ones", () => {
    const html = view({ body: { ...BODY, ticked: ["mash-water", "sparge"] }, listOpen: true });
    const list = html.slice(html.indexOf("<ol"), html.indexOf("</ol>"));
    const expected = STEPS.map((step) => {
      const state = { "mash-water": " Done", sparge: " You are here, Done" }[step.id] ?? "";
      return step.title.replace(/\s+/g, " ") + state;
    });
    expect(buttons(list).map((item) => item.label)).toEqual(expected);
    expect(buttons(list).filter((item) => item.attributes.includes('aria-current="step"'))).toHaveLength(1);
    expect(html).toContain('aria-expanded="true"');
  });

  it("lists the dry hop of the Citra starter before its warm finish", () => {
    const citra = starters.find((starter) => starter.slug === "citra-pale-ale")!;
    const body = buildBatchBody({ recipeId: "r1", recipe: { ...starterToBody(citra), equipmentProfileId: base.equipmentProfileId }, equipment: EQUIPMENT, waterProfiles: WATER })!;
    const steps = generateSteps(body.recipe_snapshot.recipe, body.calc_snapshot);
    const html = view({ body, steps, listOpen: true });
    const labels = buttons(html.slice(html.indexOf("<ol"), html.indexOf("</ol>"))).map((item) => item.label.split(":")[0]);
    expect(labels.slice(labels.indexOf("Primary"))).toEqual(["Primary", "Dry hop", "Warm finish"]);
  });

  it("offers Mark as not done instead of Done on a ticked step", () => {
    const labels = buttons(view({ body: { ...BODY, ticked: ["sparge"] } })).map((item) => item.label);
    expect(labels).toContain(TEXT.notDone);
    expect(labels).not.toContain(TEXT.done);
  });

  it("says all steps are done and still links to the batch", () => {
    const html = open(IDS);
    expect(html).toMatch(/<h1[^>]*>All steps are done<\/h1>/);
    expect(buttons(html).map((item) => item.label)).toEqual([TEXT.allSteps]);
    expect(html).toContain(`<a href="/batches/b1">${TEXT.backToBatch}</a>`);
    expect(buttons(view({ currentId: null })).map((item) => item.label)).toContain(TEXT.undo);
  });

  it("has no timer, countdown or time element", () => {
    for (const id of IDS) expect(openAt(id)).not.toMatch(/role="timer"|<time|countdown|timer/i);
  });

  it("disables only Done and Undo when read-only", () => {
    const html = view({ writable: false, lockNotice: <LockNotice progress="idle" hasBatch onTakeOver={() => undefined} /> });
    const frame = html.slice(html.indexOf('<fieldset disabled=""'), html.indexOf("</fieldset>"));
    expect(buttons(frame).map((item) => item.label)).toEqual([TEXT.done, TEXT.undo]);
    expect(frame).not.toContain("<a ");
    expect(frame).toContain(LOCK_TEXT.readOnlyCue);
    const outside = html.replace(frame, "");
    expect(outside).toContain(", all steps");
    expect(outside).toContain("<summary>");
    expect(outside).toContain('href="/batches/b1/shopping-list"');
    expect(html.match(/role="status"/g)).toHaveLength(1);
  });

  it("has one status region when writable, with the save text and the sign-in link", () => {
    const html = view({ view: { text: TEXT.authRequired, signIn: true }, localStoreFailed: true });
    expect(html.match(/role="status"/g)).toHaveLength(1);
    expect(text(html)).toContain(TEXT.authRequired);
    expect(html).toContain('href="/sign-in"');
    expect(text(html)).toContain(TEXT.noLocalStore);
    expect(html).not.toContain("<fieldset disabled");
  });

  const level = (html: string) => Number(html.match(/data-beer="[a-z]+" style="[^"]*--level:([^;"]+)/)?.[1]);

  it("puts the level at 0 with nothing ticked and at 1 with everything ticked", () => {
    expect(level(open([]))).toBe(0);
    expect(level(open(IDS))).toBe(1);
  });

  it("does not count a ticked id that is not in the step list", () => {
    expect(level(open(["gone"]))).toBe(0);
    expect(level(open([...IDS, "gone"]))).toBe(1);
  });

  it("moves the level by one share for each step ticked or unticked", () => {
    const share = 1 / STEPS.length;
    const one = level(view({ body: { ...BODY, ticked: ["sparge"] } }));
    const two = level(view({ body: { ...BODY, ticked: ["sparge", "mash-water"] } }));
    expect(one).toBeCloseTo(share, 10);
    expect(two - one).toBeCloseTo(share, 10);
    expect(level(view({ body: { ...BODY, ticked: ["mash-water"] } }))).toBeCloseTo(two - share, 10);
  });

  it("keeps the foam edge first on the level", () => {
    const html = open(["mash-water"]);
    expect(html).toMatch(/<div[^>]*data-beer="[a-z]+"[^>]*--level:[^>]*><svg[^>]*data-testid="foam-edge"/);
    expect(count(html, 'data-testid="foam-edge"')).toBe(1);
  });

  it.each([
    ["pale", 8],
    ["dark", 80],
  ])("puts the foam edge on a %s beer's colour", (tone, ebc) => {
    const numbers = { ...BODY.calc_snapshot.numbers, ebc };
    const html = open([], { ...BODY, calc_snapshot: { ...BODY.calc_snapshot, numbers } });
    const lower = html.slice(html.indexOf("data-beer"));
    expect(html).toContain(`data-beer="${tone}" style="--v2-beer:${beerColour(ebcToSrm(ebc))};--level:0"`);
    expect(lower.match(/<svg[^>]*aria-hidden="true"[^>]*data-testid="foam-edge"/g)).toHaveLength(1);
    expect(lower).toContain(">Done</button>");
  });
});
