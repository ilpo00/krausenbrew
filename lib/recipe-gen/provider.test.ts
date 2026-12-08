import { describe, expect, it } from "vitest";
import { FIXTURES } from "./fixtures";
import { FakeModel } from "./model";
import { PROVIDERS, selectModel, testProviders } from "./provider";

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

describe("testProviders", () => {
  it("has a fake entry only for RECIPE_MODEL_FAKE=1 without VERCEL or VERCEL_ENV", () => {
    const providers = testProviders({ RECIPE_MODEL_FAKE: "1", VERCEL: "", VERCEL_ENV: undefined });
    expect(Object.keys(providers)).toEqual(["fake"]);
    expect(providers.fake()).toBeInstanceOf(FakeModel);
  });

  it.each([
    ["the flag is unset", {}],
    ["the flag is 0", { RECIPE_MODEL_FAKE: "0" }],
    ["the flag is true", { RECIPE_MODEL_FAKE: "true" }],
    ["VERCEL is 1", { RECIPE_MODEL_FAKE: "1", VERCEL: "1" }],
    ["VERCEL_ENV is production", { RECIPE_MODEL_FAKE: "1", VERCEL_ENV: "production" }],
    ["VERCEL_ENV is preview", { RECIPE_MODEL_FAKE: "1", VERCEL_ENV: "preview" }],
  ])("is empty when %s", (_case, env) => {
    expect(testProviders(env)).toEqual({});
  });
});
