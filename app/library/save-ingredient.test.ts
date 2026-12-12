import { describe, expect, it, vi } from "vitest";
import type { OwnIngredient } from "../../lib/library/repository";
import { saveIngredient } from "./save-ingredient";

const ITEM: OwnIngredient = { id: "i1", version: 1, name: "Nelson", kind: "hop", body: { alphaAcidPercent: 12 } };

describe("saveIngredient", () => {
  it("returns the created item", async () => {
    const create = vi.fn(async () => ({ status: "created" as const, item: ITEM }));
    expect(await saveIngredient(create, "hop", "Nelson", { alphaAcidPercent: "12" }, true)).toEqual({ status: "created", item: ITEM });
    expect(create).toHaveBeenCalledWith({ kind: "hop", name: "Nelson", body: { alphaAcidPercent: 12 } });
  });

  it("reports field errors for empty or invalid numbers and saves nothing", async () => {
    const create = vi.fn();
    const empty = await saveIngredient(create, "hop", "Nelson", {}, true);
    const bad = await saveIngredient(create, "hop", "Nelson", { alphaAcidPercent: "abc" }, true);
    for (const outcome of [empty, bad]) {
      expect(outcome.status).toBe("fixFields");
      expect(outcome).toMatchObject({ order: ["name", "alphaAcidPercent"] });
      expect((outcome as { errors: Record<string, unknown> }).errors.alphaAcidPercent).toBeDefined();
    }
    expect(create).not.toHaveBeenCalled();
  });

  it("reports a failed save when the action fails or throws", async () => {
    const texts = { alphaAcidPercent: "12" };
    expect(await saveIngredient(async () => ({ status: "failed" }), "hop", "Nelson", texts, true)).toEqual({ status: "failed" });
    expect(await saveIngredient(async () => { throw new Error("offline"); }, "hop", "Nelson", texts, true)).toEqual({ status: "failed" });
  });

  it("maps a server-side invalid answer to field errors", async () => {
    const outcome = await saveIngredient(async () => ({ status: "invalid", errors: { name: "required" } as never }), "hop", "Nelson", { alphaAcidPercent: "12" }, true);
    expect(outcome.status).toBe("fixFields");
  });
});
