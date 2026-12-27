import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PRESET } from "../../../lib/equipment/preset";
import { assembleRecipe, type Finding } from "../../../lib/recipe-gen/assemble";
import { STOUT } from "../../../lib/recipe-gen/fixtures";
import { DraftPreview } from "./draft-preview";
import { CLONE_WARNING, findingText, type Draft } from "./messages";

const NUMBERS = { og: 1.0612, fg: 1.0134, abv: 6.27, ibu: 41.26, ebc: 55.55, preBoilL: 30, postBoilL: 27, mashL: 20, spargeL: 12 };
const FINDINGS: Finding[] = [
  { kind: "target-miss", target: "ibu", aimed: 38, computed: 41.26 },
  { kind: "unresolved", line: "hop", id: "goldings", matches: ["east-kent-goldings"] },
];

function draft(patch: Partial<Draft> = {}): Draft {
  const { body } = assembleRecipe(STOUT, PRESET, { dryHopGPerL: 1 });
  return {
    body,
    numbers: NUMBERS,
    findings: FINDINGS,
    clone: false,
    retryCount: 0,
    description: STOUT.description,
    rationale: STOUT.rationale,
    targets: STOUT.targets,
    cloneOf: null,
    ...patch,
  };
}

const escape = (text: string) => renderToString(<>{text}</>);
const html = (value: Draft) => renderToString(<DraftPreview draft={value} />);
const cell = (markup: string, id: string) => markup.match(new RegExp(`data-testid="draft-number-${id}">([^<]*)<`))?.[1];

describe("DraftPreview", () => {
  it("shows the name, rationale, the response's numbers, the targets and every finding", () => {
    const markup = html(draft());
    expect(markup).toMatch(/<h2[^>]*>Dry stout<\/h2>/);
    expect(markup).toContain(escape(STOUT.rationale));
    expect(markup).toContain("Computed by the engine");
    expect(cell(markup, "og")).toBe("1.061");
    expect(cell(markup, "fg")).toBe("1.013");
    expect(cell(markup, "abv")).toBe("6.3 %");
    expect(cell(markup, "ibu")).toBe("41.3 IBU");
    expect(cell(markup, "ebc")).toBe("55.5 EBC");
    expect(markup).toContain("Aimed at");
    for (const value of ["1.045", "38.0 IBU", "70.0 EBC", "23.0 L"]) expect(markup).toContain(`<dd>${value}</dd>`);
    for (const finding of FINDINGS) expect(markup).toContain(escape(findingText(finding)));
  });

  it("shows the description under the name and the rationale under Why this recipe", () => {
    const markup = html(draft());
    expect(markup).toMatch(new RegExp(`Dry stout</h2><p>${escape(STOUT.description)}</p>`));
    expect(markup).toMatch(new RegExp(`Why this recipe</h3><p>${escape(STOUT.rationale)}</p>`));
    expect(markup.indexOf("Why this recipe")).toBeGreaterThan(markup.indexOf("Computed by the engine"));
  });

  it("shows neither a paragraph nor a heading for an empty description and rationale", () => {
    const markup = html(draft({ description: "", rationale: "" }));
    expect(markup).not.toContain("<p>");
    expect(markup).not.toContain("Why this recipe");
  });

  it("lists the drier-than-yeast note under Notes from the engine", () => {
    const note: Finding = { kind: "drier-than-yeast", yeastPercent: 75, effectivePercent: 85.1 };
    const markup = html(draft({ findings: [note] }));
    expect(markup).toContain("Notes from the engine");
    expect(markup).toMatch(/<li>Mash schedule makes this finish drier than the yeast&#x27;s rated attenuation\./);
  });

  it("shows a dash for each number when numbers is null, and no EBC target when it is null", () => {
    const markup = html(draft({ numbers: null, targets: { ...STOUT.targets, ebc: null } }));
    for (const id of ["og", "fg", "abv", "ibu", "ebc"]) expect(cell(markup, id)).toBe("–");
    expect(markup).not.toContain("70.0 EBC");
  });

  it("never shows a positive hop or grain amount as 0", () => {
    const base = draft();
    const body = {
      ...base.body,
      fermentables: base.body.fermentables.map((line, index) => (index === 0 ? { ...line, massKg: 1e-100 } : line)),
      hops: base.body.hops.map((line) => ({ ...line, massG: 1e-100 })),
    };
    const markup = html({ ...base, body });
    expect(markup).not.toMatch(/>0(\.0+)? g</);
    expect(markup).not.toMatch(/>0(\.0+)? kg</);
    expect(markup).toContain(">&lt; 0.1 g<");
    expect(markup).toContain(">&lt; 0.01 kg<");
  });

  it("shows the clone warning and the brewery beer when clone is true and cloneOf is set", () => {
    const markup = html(draft({ clone: true, cloneOf: "Guinness Draught" }));
    expect(markup).toContain(escape(CLONE_WARNING));
    expect(markup).toContain("Clone of Guinness Draught");
  });

  it("shows the clone warning without the line when cloneOf is null", () => {
    const markup = html(draft({ clone: true, cloneOf: null }));
    expect(markup).toContain(escape(CLONE_WARNING));
    expect(markup).not.toContain("Clone of");
  });

  it("shows neither when clone is false", () => {
    const markup = html(draft({ clone: false, cloneOf: "Guinness Draught" }));
    expect(markup).not.toContain(escape(CLONE_WARNING));
    expect(markup).not.toContain("Clone of");
  });

  it("labels a hopStand hop Whirlpool and never Hop stand", () => {
    const base = draft();
    const body = { ...base.body, hops: base.body.hops.map((hop, index) => (index === 0 ? { ...hop, use: "hopStand" as const, timeMin: 20, temperatureC: 80 } : hop)) };
    const markup = html({ ...base, body });
    expect(markup).toContain("Whirlpool, 20");
    expect(markup).not.toContain("Hop stand");
  });
});
