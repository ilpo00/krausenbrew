import { describe, expect, it } from "vitest";
import { firstUnticked, lastToUndo, nextUnticked } from "./step-selection";

const STEPS = ["a", "b", "c", "d"];

describe("step selection", () => {
  it("opens on the first unticked step, ignoring ids that are not steps", () => {
    expect(firstUnticked(STEPS, [])).toBe("a");
    expect(firstUnticked(STEPS, ["gone", "a", "c"])).toBe("b");
    expect(firstUnticked(STEPS, ["d", "c", "b", "a"])).toBeNull();
  });

  it("goes to the next unticked step after Done and wraps past the end", () => {
    expect(nextUnticked(STEPS, ["b"], "b")).toBe("c");
    expect(nextUnticked(STEPS, ["b", "c", "gone"], "b")).toBe("d");
    expect(nextUnticked(STEPS, ["d", "a"], "d")).toBe("b");
    expect(nextUnticked(STEPS, STEPS, "d")).toBeNull();
  });

  it("undoes the most recent step that is still ticked, further back each time", () => {
    const doneHere = ["a", "c", "b"];
    expect(lastToUndo(doneHere, ["a", "b", "c"])).toBe("b");
    expect(lastToUndo(doneHere, ["a", "c"])).toBe("c");
    expect(lastToUndo(doneHere, ["a", "d"])).toBe("a");
    expect(lastToUndo(doneHere, ["d"])).toBeNull();
    expect(lastToUndo([], ["a"])).toBeNull();
  });
});
