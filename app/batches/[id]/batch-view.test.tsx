import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { STATUSES, validateBatchBody } from "../../../lib/batch/body";
import { EQUIPMENT, WATER, recipe } from "../../../lib/batch/fixture";
import { buildBatchBody } from "../../../lib/batch/snapshot";
import type { Reading } from "../../../lib/batch/reading";
import type { DocStatus } from "../../../lib/outbox/types";
import { BatchView, type Actions, type ReadingEntry } from "./batch-view";
import { CLONE_WARNING } from "../../recipes/create/messages";
import { TEXT, rowNote } from "./messages";

vi.mock("next/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));

const NOOP: Actions = { setBrewDate: () => undefined, stageNotes: () => undefined, flushNotes: () => undefined, addReading: async () => true, dismiss: () => undefined };
const SYNCED: DocStatus = { status: "synced", reason: null, localStoreFailed: false };
const body = () => buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER })!;
const entry = (reading: Reading, status: DocStatus = SYNCED): ReadingEntry => ({ reading, status });
const render = (recipeId: string | null, readings: ReadingEntry[] = []) =>
  renderToStaticMarkup(<BatchView body={body()} batchId="b1" recipeId={recipeId} readings={readings} actions={NOOP} />);

const bodyWithSteps = () => {
  const base = body();
  return {
    ...base,
    recipe_snapshot: {
      ...base.recipe_snapshot,
      recipe: {
        ...base.recipe_snapshot.recipe,
        fermentationSteps: [
          { id: "s1", name: "Primary", temperatureC: 19, days: 10 },
          { id: "s2", name: "Cold crash", temperatureC: 2, days: 1 },
        ],
      },
    },
  };
};

describe("BatchView fermentation", () => {
  it("lists the frozen steps in order, read-only", () => {
    const html = renderToStaticMarkup(
      <BatchView body={bodyWithSteps()} batchId="b1" recipeId="r1" readings={[]} actions={NOOP} />,
    );
    expect(html).toContain(">Fermentation</h2>");
    expect(html.indexOf("Primary")).toBeGreaterThan(-1);
    expect(html.indexOf("Primary")).toBeLessThan(html.indexOf("Cold crash"));
    expect(html).toContain("19\u00a0°C");
    expect(html).toContain("10\u00a0days");
    expect(html).toContain("1\u00a0day<");
    expect(html).toContain("Frozen when you started this batch.");
    expect(html).not.toContain("No fermentation steps in this recipe.");
    const section = html.slice(html.indexOf('aria-labelledby="fermentation-title"'), html.indexOf('aria-labelledby="readings-title"'));
    expect(section).not.toContain("<input");
    expect(section).not.toContain("<button");
  });

  it("says there are none when the recipe has no steps", () => {
    expect(render("r1")).toContain("No fermentation steps in this recipe.");
  });
});

describe("BatchView", () => {
  it("links back to the recipe while it exists", () => {
    expect(render("r1")).toContain('href="/recipes/r1"');
  });

  it("links once to the brew day checklist", () => {
    const html = render("r1");
    expect(html.match(/href="\/batches\/b1\/brew-day"/g)).toHaveLength(1);
    expect(html).toContain("Brew day checklist");
  });

  it("links once to the shopping list", () => {
    const html = render("r1");
    expect(html.match(/href="\/batches\/b1\/shopping-list"/g)).toHaveLength(1);
    expect(html).toContain("Shopping list");
  });

  it("says the recipe was deleted and still shows the batch when there is no recipe", () => {
    const html = render(null);
    expect(html).toContain("This recipe was deleted");
    expect(html).not.toContain("/recipes/");
    expect(html).toContain("Calculated and measured");
    expect(html).toContain('id="brew-date"');
  });

  it("shows the frozen numbers beside the latest measured OG and FG", () => {
    const { numbers } = body().calc_snapshot;
    const html = render("r1", [
      entry({ id: "a", role: "og", gravitySg: 1.05, measuredAt: "2026-12-01T10:00:00Z" }),
      entry({ id: "b", role: "og", gravitySg: 1.052, measuredAt: "2026-12-02T10:00:00Z" }),
    ]);
    expect(html).toContain(`${numbers.og.toFixed(3)}\u00a0SG`);
    expect(html).toContain(`${numbers.fg.toFixed(3)}\u00a0SG`);
    expect(html).toContain("1.052\u00a0SG");
    expect(html).toContain("Not measured yet");
    expect(html).toContain("1.050\u00a0SG");
    expect(html).toContain(`${numbers.ibu.toFixed(1)}\u00a0IBU`);
    expect(html).toContain(`${numbers.ebc.toFixed(1)}\u00a0EBC`);
  });

  it("compares nothing: no difference, score or parity wording", () => {
    const html = render("r1", [entry({ id: "a", role: "og", gravitySg: 1.05, measuredAt: "2026-12-01T10:00:00Z" })]);
    expect(html).not.toMatch(/differen|parity|score|variance|accura|deviat/i);
  });

  it("keeps a rejected reading out of Measured, says why in plain words and labels FG as an estimate", () => {
    const html = render("r1", [
      entry({ id: "a", role: "og", gravitySg: 1.052, measuredAt: "2026-12-02T10:00:00Z" }, { status: "rejected", reason: "invalid_row", localStoreFailed: false }),
    ]);
    expect(html).toContain("Not measured yet");
    expect(html).not.toMatch(/<td>1\.052/);
    expect(html).toContain("The server didn&#x27;t accept this reading. Dismiss it and add it again.");
    expect(html).not.toContain("invalid_row");
    expect(html).toContain("Final gravity (estimate)");
  });

  it("marks a reading that is only on this computer and offers to dismiss a rejected one", () => {
    const reading: Reading = { id: "a", role: "fg", gravitySg: 1.01, measuredAt: "2026-12-05T10:00:00Z" };
    expect(render("r1", [entry(reading, { status: "local-only", reason: null, localStoreFailed: false })])).toContain("Saved on this computer");
    const rejected = render("r1", [entry(reading, { status: "rejected", reason: "new row violates check", localStoreFailed: false })]);
    expect(rejected).toContain("Dismiss rejected FG reading 1.010");
    expect(rowNote(SYNCED)).toBeNull();
  });
});

describe("BatchView status", () => {
  it.each(STATUSES)("has no status control or label for a %s batch", (status) => {
    const html = renderToStaticMarkup(
      <BatchView body={{ ...body(), status }} batchId="b1" recipeId="r1" readings={[]} actions={NOOP} />,
    );
    expect(html).not.toContain("batch-status");
    expect(html).not.toMatch(/>Status</);
    expect(html).not.toMatch(/>(Planned|Brewing|Fermenting|Done)<\/option>/);
    expect(html).toContain('id="brew-date"');
  });
});

type FieldProps = {
  id?: string;
  children?: ReactNode;
  onClick?: (event: { currentTarget: { showPicker: () => void } }) => void;
  onFocus?: unknown;
  onKeyDown?: unknown;
};

function findById(node: ReactNode, id: string): ReactElement<FieldProps> | null {
  if (Array.isArray(node)) return node.reduce<ReactElement<FieldProps> | null>((found, child) => found ?? findById(child, id), null);
  if (!isValidElement<FieldProps>(node)) return null;
  return node.props.id === id ? node : findById(node.props.children, id);
}

describe("BatchView brew date picker", () => {
  it("opens the calendar on click and has no focus or key handler", () => {
    const input = findById(BatchView({ body: body(), batchId: "b1", recipeId: "r1", readings: [], actions: NOOP }), "brew-date")!;
    const showPicker = vi.fn();
    input.props.onClick!({ currentTarget: { showPicker } });
    expect(showPicker).toHaveBeenCalledTimes(1);
    expect(input.props.onFocus).toBeUndefined();
    expect(input.props.onKeyDown).toBeUndefined();
  });
});

describe("BatchView measured ABV", () => {
  const reading = (id: string, role: "og" | "fg", gravitySg: number, day = 1): Reading => ({
    id,
    role,
    gravitySg,
    measuredAt: `2026-12-0${day}T10:00:00Z`,
  });
  const rejected: DocStatus = { status: "rejected", reason: "invalid_row", localStoreFailed: false };
  const measuredAbv = (readings: ReadingEntry[]) => {
    const row = render("r1", readings).match(/<th scope="row">Alcohol by volume<\/th><td>[^<]*<\/td><td>(.*?)<\/td><\/tr>/)![1];
    return row.includes("Not measured") ? "missing" : row;
  };

  it("shows ABV from the latest OG and FG", () => {
    expect(measuredAbv([entry(reading("a", "og", 1.051)), entry(reading("b", "fg", 1.012))])).toBe("5.1\u00a0%");
  });

  it("uses the latest accepted reading of each role", () => {
    const readings = [
      entry(reading("c", "fg", 1.012, 3)),
      entry(reading("a", "og", 1.051)),
      entry(reading("b", "fg", 1.03, 2)),
      entry(reading("d", "fg", 1.001, 4), rejected),
      entry(reading("e", "og", 1.09, 5), rejected),
    ];
    expect(measuredAbv(readings)).toBe("5.1\u00a0%");
  });

  it("shows zero when FG equals OG", () => {
    expect(measuredAbv([entry(reading("a", "og", 1.012)), entry(reading("b", "fg", 1.012))])).toBe("0.0\u00a0%");
  });

  it.each([
    ["only an OG", [entry(reading("a", "og", 1.051))]],
    ["only an FG", [entry(reading("b", "fg", 1.012))]],
    ["no readings", []],
    ["a rejected FG only", [entry(reading("a", "og", 1.051)), entry(reading("b", "fg", 1.012), rejected)]],
    ["a rejected OG only", [entry(reading("a", "og", 1.051), rejected), entry(reading("b", "fg", 1.012))]],
    ["FG above OG", [entry(reading("a", "og", 1.012)), entry(reading("b", "fg", 1.051))]],
  ])("keeps the placeholder with %s", (_name, readings) => {
    expect(measuredAbv(readings)).toBe("missing");
  });
});

describe("BatchView FG above OG", () => {
  const reading = (id: string, role: "og" | "fg", gravitySg: number, day = 1): Reading => ({
    id,
    role,
    gravitySg,
    measuredAt: `2026-12-0${day}T10:00:00Z`,
  });
  const rejected: DocStatus = { status: "rejected", reason: "invalid_row", localStoreFailed: false };
  const wording = "Final gravity is higher than original gravity. Check the readings and add a corrected one.";

  it("raises an alert beside the table and leaves measured ABV empty", () => {
    const html = render("r1", [entry(reading("a", "og", 1.012)), entry(reading("b", "fg", 1.051))]);
    expect(TEXT.fgAboveOg).toBe(wording);
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html).not.toContain('role="status"');
    expect(html).toMatch(new RegExp(`</table></div><p role="alert"[^>]*>${wording.replaceAll(".", "\\.")}</p>`));
    expect(html).toMatch(/Alcohol by volume<\/th><td>[^<]*<\/td><td><span aria-hidden="true">—/);
  });

  it.each([
    ["FG equal to OG", [entry(reading("a", "og", 1.012)), entry(reading("b", "fg", 1.012))]],
    ["FG below OG", [entry(reading("a", "og", 1.051)), entry(reading("b", "fg", 1.012))]],
    ["only an OG", [entry(reading("a", "og", 1.051))]],
    ["only an FG", [entry(reading("b", "fg", 1.051))]],
    ["no readings", []],
    ["a rejected high FG", [entry(reading("a", "og", 1.012)), entry(reading("b", "fg", 1.051), rejected)]],
  ])("shows no alert with %s", (_name, readings) => {
    const html = render("r1", readings);
    expect(html).not.toContain('role="alert"');
    expect(html).not.toContain(wording);
  });

  it("clears once a later reading corrects the FG", () => {
    const html = render("r1", [
      entry(reading("a", "og", 1.05)),
      entry(reading("b", "fg", 1.06, 2)),
      entry(reading("c", "fg", 1.012, 3)),
    ]);
    expect(html).not.toContain('role="alert"');
    expect(html).toContain("5.0\u00a0%");
  });
});

describe("BatchView clone note", () => {
  const warning = renderToStaticMarkup(<>{CLONE_WARNING}</>);

  it("keeps the clone keys in the snapshot and shows the note before Details", () => {
    const cloned = buildBatchBody({
      recipeId: "r1",
      recipe: { ...recipe(), clone: true, cloneOf: "Guinness Draught" },
      equipment: EQUIPMENT,
      waterProfiles: WATER,
    })!;
    expect(cloned.recipe_snapshot.recipe).toMatchObject({ clone: true, cloneOf: "Guinness Draught" });
    expect(validateBatchBody(cloned)).toBe(true);
    const html = renderToStaticMarkup(<BatchView body={cloned} batchId="b1" recipeId="r1" readings={[]} actions={NOOP} />);
    expect(html).toContain(warning);
    expect(html).toContain("Clone of Guinness Draught");
    expect(html.indexOf(warning)).toBeLessThan(html.indexOf(">Details</h2>"));
    expect(html.indexOf("Clone of Guinness Draught")).toBeLessThan(html.indexOf(">Details</h2>"));
  });

  it("shows no note for a recipe that is not a clone", () => {
    const html = render("r1");
    expect(html).not.toContain(warning);
    expect(html).not.toContain("Clone of");
  });
});
