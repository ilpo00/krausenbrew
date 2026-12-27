import { ebcToSrm } from "@krausenbrew/brew-calc";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { STATUS_LABELS, type BatchStatus } from "../lib/batch/body";
import { generateSteps } from "../lib/batch/brew-day";
import { stepCopy } from "../lib/batch/brew-day-copy";
import { EQUIPMENT, WATER, recipe } from "../lib/batch/fixture";
import type { RecentBatch, RecentBatches } from "../lib/batch/repository";
import { buildBatchBody } from "../lib/batch/snapshot";
import { pickBuildAround } from "../lib/home/build-around";
import { beerColour } from "../lib/recipe/workbench";
import type { DashboardProps } from "./dashboard";
import { DashboardV2 } from "./dashboard-v2";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("./dashboard-lazy", async () => {
  const { ContinueRecipe } = await import("./continue-recipe");
  const { NewRecipeButton } = await import("./recipes/new-recipe-button");
  return { LazyContinueRecipe: ContinueRecipe, LazyNewRecipeButton: NewRecipeButton };
});

function batch(id: string, status: BatchStatus, ticked: string[] = []): RecentBatch {
  const body = buildBatchBody({ recipeId: "r1", recipe: { ...recipe(), name: `Batch ${id}` }, equipment: EQUIPMENT, waterProfiles: WATER })!;
  return { id, brewDate: "2026-12-04", body: { ...body, status, ticked }, latestGravity: null };
}

const stepsOf = ({ body }: RecentBatch) => generateSteps(body.recipe_snapshot.recipe, body.calc_snapshot);
const list = (...batches: RecentBatch[]): RecentBatches => ({ batches, readingsLoaded: true });

function render(batches: RecentBatches | null, props: Partial<DashboardProps> = {}) {
  return renderToStaticMarkup(
    <DashboardV2
      userId="u1"
      name="Ada"
      recipe={{ status: "found", id: "r1", version: 1, name: "Pale ale", styleId: null, body: recipe() }}
      equipment={EQUIPMENT}
      library={{ ingredients: [], styles: [] }}
      batches={batches}
      pick={pickBuildAround(new Date("2026-01-01T00:00:00Z"))}
      {...props}
    />,
  ).replaceAll("&#x27;", "'");
}

const panel = (html: string, id: string) => {
  const start = html.indexOf(`aria-labelledby="${id}"`);
  return start < 0 ? "" : html.slice(start, html.indexOf("</section>", start));
};
const next = (html: string) => panel(html, "next-title");

describe("DashboardV2", () => {
  it("puts the next step panel before New recipe and every other panel, preferring the brewing batch", () => {
    const html = render(list(batch("b1", "planned"), batch("b2", "brewing")));
    const order = ['aria-labelledby="next-title"', ">New recipe</button>", 'id="continue-title"', 'id="batches-title"', 'id="build-around-title"'].map(
      (marker) => html.indexOf(marker),
    );
    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(next(html)).toContain(">Batch b2</h2>");
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).not.toContain("Welcome back");
  });

  it("takes the first batch when none is brewing", () => {
    expect(next(render(list(batch("b1", "planned"), batch("b2", "fermenting"))))).toContain(">Batch b1</h2>");
  });

  it.each(["planned", "brewing"] as const)("shows the first unticked step of a %s batch in the snapshot colour", (status) => {
    const steps = stepsOf(batch("b1", status));
    expect(steps.length).toBeGreaterThanOrEqual(4);
    const current = batch("b1", status, [steps[0].id, steps[1].id]);
    current.body.calc_snapshot = { ...current.body.calc_snapshot, numbers: { ...current.body.calc_snapshot.numbers, ebc: 80 } };
    const html = render(list(current));
    const panel = next(html);
    const step = stepsOf(current)[2];
    expect(step.amount).toBeDefined();
    expect(panel).toContain(`>${stepCopy(step.id, current.body.recipe_snapshot.recipe)!.title}</p>`);
    expect(panel).toContain(`>${step.amount}</p>`);
    expect(panel).not.toContain(stepCopy(steps[0].id, current.body.recipe_snapshot.recipe)!.title);
    expect(panel).not.toContain(stepCopy(steps[3].id, current.body.recipe_snapshot.recipe)!.title);
    expect(panel).toContain('href="/batches/b1/brew-day"');
    expect(html).toContain(`data-beer="dark" style="--v2-beer:${beerColour(ebcToSrm(80))}"`);
  });

  it.each([
    ["fermenting", () => batch("b1", "fermenting")],
    ["brewing", () => batch("b1", "brewing", stepsOf(batch("b1", "brewing")).map((step) => step.id))],
  ] as const)("shows the status and Batch log for a %s batch with nothing left to do", (status, make) => {
    const current = make();
    const panel = next(render(list(current)));
    expect(panel).toContain(`>${STATUS_LABELS[status]}</p>`);
    expect(panel).toMatch(/<a[^>]*href="\/batches\/b1"[^>]*>Batch log<\/a>/);
    expect(panel).not.toContain("brew-day");
    for (const step of stepsOf(current)) expect(panel).not.toContain(stepCopy(step.id, current.body.recipe_snapshot.recipe)!.title);
  });

  it.each([
    ["no batches", list(), "No batches in progress. Open a recipe and choose Brew this."],
    ["a failed batch read", null, "Couldn't load your batches. Reload the page to try again."],
  ])("has no next step panel with %s", (_label, batches, text) => {
    const html = render(batches);
    expect(html).not.toContain("next-title");
    expect(html).toContain(`>${text}</p>`);
  });

  it("batch rows carry the snapshot beer colour", () => {
    const rows = [8, 80].map((ebc, index) => {
      const row = batch(`b${index}`, "planned");
      row.body.calc_snapshot = { ...row.body.calc_snapshot, numbers: { ...row.body.calc_snapshot.numbers, ebc } };
      return row;
    });
    const html = render(list(...rows));
    expect(panel(html, "batches-title").match(/<span[^>]*data-beer[^>]*><\/span>/g)).toEqual(
      [
        ["pale", 8],
        ["dark", 80],
      ].map(([tone, ebc]) => `<span aria-hidden="true" data-beer="${tone}" style="--v2-beer:${beerColour(ebcToSrm(Number(ebc)))}"></span>`),
    );
    for (const id of ["continue-title", "build-around-title"]) {
      expect(panel(html, id)).not.toBe("");
      expect(panel(html, id)).not.toContain("data-beer");
    }
  });

  it("keeps the card actions and their order", () => {
    const pick = pickBuildAround(new Date("2026-01-01T00:00:00Z"));
    const html = render(list(batch("b1", "planned")));
    const cards = ["continue-title", "batches-title", "build-around-title"].map((id) => panel(html, id)).join("");
    expect([...cards.matchAll(/<(h2|a|button)\b[^>]*>([^<]*)<\/\1>/g)].map((match) => match[2])).toEqual([
      "Continue",
      "Open recipe",
      "All recipes",
      "Batches",
      "Batch log",
      "Brew day checklist",
      "Shopping list",
      "Finished batches",
      "Build around",
      `Start a recipe with ${pick.name}`,
    ]);
    expect(html.indexOf('id="continue-title"')).toBeLessThan(html.indexOf('id="batches-title"'));
    expect(html.indexOf('id="batches-title"')).toBeLessThan(html.indexOf('id="build-around-title"'));
  });
});
