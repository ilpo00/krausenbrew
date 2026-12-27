import { describe, expect, it } from "vitest";
import { newRecipeBody } from "../../../lib/recipe/body";
import { createEditGate } from "./edit-gate";

describe("recipe edit gate", () => {
  it("flush waits for a commit that is already being written", async () => {
    const gate = createEditGate();
    let written = () => undefined as void;
    gate.bind({ commit: () => new Promise<void>((resolve) => (written = resolve)), release: async () => true });
    gate.open(newRecipeBody("Pale ale"));
    gate.edit((body) => ({ ...body, name: "Amber" }), "now");

    let flushed = false;
    const flushing = gate.flush().then(() => (flushed = true));
    await new Promise((resolve) => setTimeout(resolve));
    expect(flushed).toBe(false);

    written();
    await flushing;
    expect(flushed).toBe(true);
  });
});
