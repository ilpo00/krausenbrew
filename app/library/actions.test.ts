import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateCustomIngredient, updateCustomStyle } from "./actions";

const from = vi.fn();
vi.mock("../../lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) }, from }),
}));

const STYLE_BODY = { ogMin: 1.044, ogMax: 1.056, fgMin: 1.008, fgMax: 1.014, ibuMin: 20, ibuMax: 40, srmMin: 3, srmMax: 7, abvMin: 4.5, abvMax: 5.5 };
const REF = { id: "row-1", version: 1 };

describe("update actions", () => {
  beforeEach(() => from.mockClear());

  it.each([
    ["a blank ingredient name", { kind: "hop", name: " ", body: { alphaAcidPercent: 12 } }, "name"],
    ["an alpha acid out of range", { kind: "hop", name: "Hop", body: { alphaAcidPercent: 99 } }, "alphaAcidPercent"],
  ])("returns a field error for %s and writes nothing", async (_label, input, field) => {
    const result = await updateCustomIngredient({ ...REF, ...input });
    expect(result).toMatchObject({ status: "invalid", errors: { [field]: "range" } });
    expect(from).not.toHaveBeenCalled();
  });

  it.each([
    ["a blank style name", { name: "", body: STYLE_BODY }, "name"],
    ["a gravity out of range", { name: "Pale", body: { ...STYLE_BODY, ogMin: 2, ogMax: 2 } }, "ogMin"],
  ])("returns a field error for %s and writes nothing", async (_label, input, field) => {
    const result = await updateCustomStyle({ ...REF, ...input });
    expect(result).toMatchObject({ status: "invalid", errors: { [field]: "range" } });
    expect(from).not.toHaveBeenCalled();
  });
});
