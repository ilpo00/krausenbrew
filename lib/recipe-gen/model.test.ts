import { describe, expect, it } from "vitest";
import { FIXTURES, STOUT } from "./fixtures";
import { FakeModel } from "./model";

describe("FakeModel", () => {
  it("resolves to the fixture for a known prompt", async () => {
    await expect(new FakeModel(FIXTURES).generate({ prompt: "a dry stout" })).resolves.toEqual(STOUT);
  });

  it("returns a copy, so mutating a result does not change the next call", async () => {
    const model = new FakeModel(FIXTURES);
    const first = (await model.generate({ prompt: "a dry stout" })) as typeof STOUT;
    first.name = "Changed";
    first.fermentables[0].sharePercent = 1;
    await expect(model.generate({ prompt: "a dry stout" })).resolves.toEqual(STOUT);
    expect(STOUT.name).toBe("Dry stout");
  });

  it("rejects an unknown prompt", async () => {
    const model = new FakeModel(FIXTURES);
    await expect(model.generate({ prompt: "a lager" })).rejects.toThrow("a lager");
    await expect(model.generate({ prompt: "toString" })).rejects.toThrow("toString");
  });
});
