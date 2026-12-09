import { describe, expect, it } from "vitest";
import { validateBatchBody, type BatchBody } from "./body";
import { EQUIPMENT, WATER, recipe } from "./fixture";
import { buildBatchBody } from "./snapshot";
import { archiveBatch, finishBatch, reopenBatch, restoreBatch, setOpenStatus } from "./status";

const base = (): BatchBody => buildBatchBody({ recipeId: "r1", recipe: recipe(), equipment: EQUIPMENT, waterProfiles: WATER })!;

describe("batch status transitions", () => {
  it("sets an open status and leaves a finished batch alone", () => {
    expect(setOpenStatus(base(), "brewing").status).toBe("brewing");
    const finished = finishBatch(base());
    expect(setOpenStatus(finished, "planned")).toBe(finished);
  });

  it.each(["planned", "brewing", "fermenting"] as const)("finishes a %s batch and reopens it to %s", (status) => {
    const finished = finishBatch({ ...base(), status });
    expect(finished).toMatchObject({ status: "done", finishedFrom: status });
    expect(validateBatchBody(finished)).toBe(true);
    const reopened = reopenBatch(finished);
    expect(reopened.status).toBe(status);
    expect("finishedFrom" in reopened).toBe(false);
  });

  it("reopens to fermenting when the previous status is unknown", () => {
    expect(reopenBatch({ ...base(), status: "done" }).status).toBe("fermenting");
  });

  it("changes nothing when finishing a finished batch or reopening an open one", () => {
    const finished = finishBatch({ ...base(), status: "brewing" });
    expect(finishBatch(finished)).toBe(finished);
    const open = base();
    expect(reopenBatch(open)).toBe(open);
  });

  it("archives and restores without touching the status", () => {
    const finished = finishBatch({ ...base(), status: "brewing" });
    const archived = archiveBatch(finished);
    expect(archived).toMatchObject({ archived: true, status: "done", finishedFrom: "brewing" });
    const restored = restoreBatch(archived);
    expect(restored).toEqual(finished);
    expect("archived" in restored).toBe(false);
  });
});
