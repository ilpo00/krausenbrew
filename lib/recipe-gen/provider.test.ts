import { describe, expect, it } from "vitest";
import { FIXTURES } from "./fixtures";
import { FakeModel } from "./model";
import { PROVIDERS, selectModel } from "./provider";

const registry = { fake: () => new FakeModel(FIXTURES) };

describe("selectModel", () => {
  it("is provider_unset when the provider var is missing or empty", () => {
    expect(selectModel({}, registry)).toEqual({ status: "not_configured", reason: "provider_unset" });
    expect(selectModel({ RECIPE_MODEL_PROVIDER: "", RECIPE_MONTHLY_COST_CEILING_USD: "50" }, registry)).toEqual({
      status: "not_configured",
      reason: "provider_unset",
    });
  });

  it.each([
    ["unset", undefined],
    ["empty", ""],
    ["zero", "0"],
    ["negative", "-5"],
    ["not a number", "fifty"],
    ["infinite", "Infinity"],
  ])("is cost_ceiling_unset for a registered provider when the ceiling is %s", (_case, ceiling) => {
    expect(selectModel({ RECIPE_MODEL_PROVIDER: "fake", RECIPE_MONTHLY_COST_CEILING_USD: ceiling }, registry)).toEqual({
      status: "not_configured",
      reason: "cost_ceiling_unset",
    });
  });

  it("is unknown_provider for an unregistered name", () => {
    expect(selectModel({ RECIPE_MODEL_PROVIDER: "other", RECIPE_MONTHLY_COST_CEILING_USD: "50" }, registry)).toEqual({
      status: "not_configured",
      reason: "unknown_provider",
    });
    expect(selectModel({ RECIPE_MODEL_PROVIDER: "toString", RECIPE_MONTHLY_COST_CEILING_USD: "50" }, registry)).toEqual({
      status: "not_configured",
      reason: "unknown_provider",
    });
  });

  it("is ready only with a registered provider and a positive ceiling", () => {
    const selection = selectModel({ RECIPE_MODEL_PROVIDER: "fake", RECIPE_MONTHLY_COST_CEILING_USD: "0.5" }, registry);
    expect(selection.status).toBe("ready");
    if (selection.status !== "ready") return;
    expect(selection.provider).toBe("fake");
    expect(selection.model).toBeInstanceOf(FakeModel);
  });

  it("is never ready with the production registry", () => {
    expect(PROVIDERS).toEqual({});
    expect(selectModel({ RECIPE_MODEL_PROVIDER: "fake", RECIPE_MONTHLY_COST_CEILING_USD: "50" }, PROVIDERS)).toEqual({
      status: "not_configured",
      reason: "unknown_provider",
    });
  });
});
