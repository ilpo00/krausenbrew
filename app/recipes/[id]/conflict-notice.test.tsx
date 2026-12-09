import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { newRecipeBody, type RecipeBody } from "../../../lib/recipe/body";
import { normalise } from "../../../lib/recipe/compare";
import {
  CONFLICT_COMPARE_ID,
  CONFLICT_ERROR_ID,
  CONFLICT_REGION_ID,
  CONFLICT_TITLE_ID,
  ConflictNotice,
  RestoredNotice,
  createConflictActions,
  type ConflictDeps,
  type RestoreState,
} from "./conflict-notice";
import { createEditGate } from "./edit-gate";
import { TEXT } from "./messages";

const yours = newRecipeBody("My ale");
const other: RecipeBody = { ...newRecipeBody("Their ale"), batchSizeL: 20 };
const names = {
  style: (id: string | null) => id ?? "None",
  equipment: (id: string | null) => id ?? "None",
  waterProfile: (id: string | null) => id ?? "None",
};
const unescape = (html: string) => html.replaceAll("&#x27;", "'");

function harness(open = false, applies = true, kept = true, restoreState: RestoreState = "idle") {
  const log = {
    edits: [] as { body: RecipeBody; mode: string }[],
    open: [] as boolean[],
    focus: [] as string[],
    settled: 0,
    states: [] as RestoreState[],
    order: [] as string[],
  };
  const deps: ConflictDeps = {
    edit: (update, mode) => {
      log.order.push("edit");
      log.edits.push({ body: update(yours), mode });
      return applies;
    },
    other,
    open,
    restoreState,
    setRestoreState: (state) => log.states.push(state),
    keep: async () => {
      log.order.push("keep");
      return kept;
    },
    setOpen: (next) => log.open.push(next),
    focus: (id) => log.focus.push(id),
    settle: () => (log.settled += 1),
  };
  return { log, actions: createConflictActions(deps), deps };
}

describe("conflict notice", () => {
  it("renders the notice text and the three buttons, with no comparison until Compare opens", () => {
    const html = unescape(renderToStaticMarkup(<ConflictNotice yours={yours} other={other} names={names} deps={harness().deps} />));
    expect(html).toContain(TEXT.conflictNotice);
    expect(html).not.toContain("history");
    expect(html).toMatch(/<div role="status"/);
    for (const label of [TEXT.conflictCompare, TEXT.conflictRestore, TEXT.conflictDismiss]) {
      expect(html).toMatch(new RegExp(`<button type="button"[^>]*>${label}</button>`));
    }
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain(CONFLICT_REGION_ID + '"');
  });

  it("shows both versions and the difference wording when open", () => {
    const html = unescape(renderToStaticMarkup(<ConflictNotice yours={yours} other={other} names={names} deps={harness(true).deps} />));
    expect(html).toContain(`id="${CONFLICT_REGION_ID}"`);
    expect(html).toContain(`>${TEXT.conflictYours}</th>`);
    expect(html).toContain(`>${TEXT.conflictOther}</th>`);
    expect(html).toContain("My ale");
    expect(html).toContain("Their ale");
    expect(html).toContain(`>${TEXT.conflictChanged}</td>`);
    expect(html).toContain(TEXT.conflictClose);
    expect(html).toContain('aria-expanded="true"');
  });

  it("says there are no differences for identical versions", () => {
    const html = renderToStaticMarkup(
      <ConflictNotice yours={yours} other={yours} names={names} deps={{ ...harness(true).deps, other: yours }} />,
    );
    expect(html).toContain(TEXT.conflictNone);
    expect(html).not.toContain("<table");
  });

  it("names a line that exists on one side only", () => {
    const extra: RecipeBody = { ...other, yeasts: [{ id: "y1", name: "US-05", attenuation: 0.8 }] };
    const html = renderToStaticMarkup(<ConflictNotice yours={yours} other={extra} names={names} deps={harness(true).deps} />);
    expect(html).toContain(TEXT.conflictOnlyOther);
    expect(html).toContain(TEXT.conflictAbsent);
  });

  it("lists a water salt, a mash step and a fermentation step difference and no longer says they are not compared", () => {
    const withExtras: RecipeBody = {
      ...other,
      water: { ...other.water, mashSalts: { ...other.water.mashSalts, gypsum: 2.5 } },
      mashSteps: [{ id: "mash-step-1", temperatureC: 66, timeMin: null }, { id: "m2", temperatureC: 72, timeMin: 15 }],
      fermentationSteps: [{ id: "f1", name: "Primary", temperatureC: 19, days: 10 }],
    };
    const html = unescape(renderToStaticMarkup(<ConflictNotice yours={yours} other={withExtras} names={names} deps={harness(true).deps} />));
    expect(html).toContain("Water: Mash gypsum");
    expect(html).toContain("Mash step: 72\u00a0°C, 15\u00a0min");
    expect(html).toContain("Fermentation step: Primary, 19\u00a0°C, 10\u00a0days");
    expect(html).toContain(TEXT.conflictNotCompared);
    expect(TEXT.conflictNotCompared).not.toMatch(/salts|mash|fermentation/i);
  });

  it("opens the region and moves focus into it, then Escape closes it and focuses Compare", () => {
    const closed = harness(false);
    closed.actions.toggle();
    expect(closed.log.open).toEqual([true]);
    expect(closed.log.focus).toEqual([CONFLICT_TITLE_ID]);

    const opened = harness(true);
    expect(opened.actions.keyDown("Escape")).toBe(true);
    expect(opened.log.open).toEqual([false]);
    expect(opened.log.focus).toEqual([CONFLICT_COMPARE_ID]);
    expect(opened.actions.keyDown("a")).toBe(false);
    expect(closed.actions.keyDown("Escape")).toBe(false);
    expect(closed.log.focus).toEqual([CONFLICT_TITLE_ID]);
  });

  it("closes with the Close button and with Compare, both returning focus to Compare", () => {
    const first = harness(true);
    first.actions.close();
    const second = harness(true);
    second.actions.toggle();
    expect(first.log.focus).toEqual([CONFLICT_COMPARE_ID]);
    expect(second.log.focus).toEqual([CONFLICT_COMPARE_ID]);
  });

  it("keeps the replaced version first, then restores through one edit with the normalised other body and mode now", async () => {
    const { log, actions } = harness();
    await actions.restore();
    expect(log.order).toEqual(["keep", "edit"]);
    expect(log.edits).toEqual([{ body: normalise(other), mode: "now" }]);
    expect(log.states).toEqual(["busy", "idle"]);
    expect(log.settled).toBe(1);
  });

  it("refuses the restore, keeps the notice and focuses the error when keeping fails", async () => {
    const { log, actions } = harness(false, true, false);
    await actions.restore();
    expect(log.edits).toEqual([]);
    expect(log.settled).toBe(0);
    expect(log.states).toEqual(["busy", "failed"]);
    expect(log.focus).toEqual([CONFLICT_ERROR_ID]);
  });

  it("ignores a second Restore while one is running", async () => {
    const { log, actions } = harness(false, true, true, "busy");
    await actions.restore();
    expect(log.order).toEqual([]);
  });

  it("shows the failure as an alert only after a failed restore, and aria-disables Restore while busy", () => {
    const failed = renderToStaticMarkup(
      <ConflictNotice yours={yours} other={other} names={names} deps={harness(false, true, true, "failed").deps} />,
    );
    expect(unescape(failed)).toContain(TEXT.conflictKeepFailed);
    expect(failed).toContain(`id="${CONFLICT_ERROR_ID}"`);
    const busy = renderToStaticMarkup(<ConflictNotice yours={yours} other={other} names={names} deps={harness(false, true, true, "busy").deps} />);
    expect(busy).toMatch(/aria-disabled="true"[^>]*>Restore other version</);
    expect(busy).toMatch(/<div role="status"[\s\S]*Restoring the other version…/);
    const idle = renderToStaticMarkup(<ConflictNotice yours={yours} other={other} names={names} deps={harness().deps} />);
    expect(idle).not.toContain(TEXT.conflictRestoring);
    expect(busy).not.toContain(CONFLICT_ERROR_ID);
  });

  it("fails the restore instead of staying busy when keep throws", async () => {
    const { log, deps } = harness();
    const actions = createConflictActions({
      ...deps,
      keep: async () => {
        throw new Error("network");
      },
    });
    await actions.restore();
    expect(log.states).toEqual(["busy", "failed"]);
    expect(log.edits).toHaveLength(0);
    expect(log.focus).toEqual([CONFLICT_ERROR_ID]);
  });

  it("keeps the notice when the restore edit is refused", async () => {
    const { log, actions } = harness(false, false);
    await actions.restore();
    expect(log.edits).toHaveLength(1);
    expect(log.settled).toBe(0);
  });

  it("does nothing in a read-only tab: the locked edit gate refuses the restore and the notice stays", async () => {
    const gate = createEditGate();
    gate.bind({ commit: async () => undefined, release: async () => true });
    gate.open(yours);
    gate.lock();
    const { log, deps } = harness();
    const locked = createConflictActions({ ...deps, edit: (update, mode) => gate.edit(update, mode) !== null });
    await locked.restore();
    expect(log.settled).toBe(0);
    expect(gate.body()).toBe(yours);
  });

  it("dismisses without any edit", () => {
    const { log, actions } = harness();
    actions.dismiss();
    expect(log.settled).toBe(1);
    expect(log.edits).toEqual([]);
  });

  it("offers to put the previous version back after a restore", () => {
    const html = unescape(renderToStaticMarkup(<RestoredNotice onPutBack={() => undefined} onDismiss={() => undefined} />));
    expect(html).toContain(TEXT.conflictRestored);
    expect(html).toContain(TEXT.conflictPutBack);
  });
});
