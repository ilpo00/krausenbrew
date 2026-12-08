import { catalog, fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { describe, expect, it, vi } from "vitest";
import { newRecipeBody } from "./body";
import { newLine } from "./edit";
import { ingredientToBody, startFromIngredient } from "./start-ingredient";

const LIST = { fermentable: "fermentables", hop: "hops", yeast: "yeasts" } as const;
const cases = catalog.map((item) => [`${item.type}/${item.id}`, item] as const);
const hop = catalog.find((item) => item.type === "hop")!;

function fakeOutbox(create: () => Promise<void> = async () => {}) {
  return { create: vi.fn(create), insertRow: vi.fn(async () => {}) };
}

describe("ingredientToBody", () => {
  it.each(cases)("%s: one line in its own list with the catalogue facts, the other lists empty", (_, item) => {
    const body = ingredientToBody(item);
    const blank = newRecipeBody(`${item.name} recipe`);
    const list = LIST[item.type];
    expect(body.name).toBe(`${item.name} recipe`);
    expect(body.mashSteps).toEqual(blank.mashSteps);
    expect(body.water).toEqual(blank.water);
    for (const other of Object.values(LIST)) expect(body[other]).toHaveLength(other === list ? 1 : 0);
    const id = { fermentable: "f-1", hop: "h-1", yeast: "y-1" }[item.type];
    const amount = item.type === "fermentable" ? { massKg: item.category === "base malt" ? 4 : 0.25 } : item.type === "hop" ? { massG: 25 } : {};
    expect(body[list][0]).toEqual({ ...newLine(item, id, blank.boilTimeMin), ...amount });
  });

  it("gives a base malt 4 kg and any other fermentable 0.25 kg", () => {
    expect(fermentables.some((item) => item.category === "base malt")).toBe(true);
    expect(fermentables.some((item) => item.category !== "base malt")).toBe(true);
    for (const item of fermentables) {
      const [line] = ingredientToBody({ type: "fermentable", ...item }).fermentables;
      expect(line.massKg).toBe(item.category === "base malt" ? 4 : 0.25);
      expect(line.use).toBe("mash");
    }
  });

  it("gives a hop 25 g boiled for the recipe's boil time", () => {
    for (const item of hops) {
      const body = ingredientToBody({ type: "hop", ...item });
      expect(body.hops[0]).toMatchObject({ massG: 25, use: "boil", timeMin: body.boilTimeMin, alphaAcidPercent: item.alphaAcidPercent });
    }
  });

  it("gives a yeast its catalogue attenuation and no amount", () => {
    for (const item of yeasts) {
      const [line] = ingredientToBody({ type: "yeast", ...item }).yeasts;
      expect(line).toEqual(newLine({ type: "yeast", ...item }, "y-1", 60));
    }
  });
});

describe("startFromIngredient", () => {
  it("creates one recipe from the ingredient through the outbox and returns its id", async () => {
    const outbox = fakeOutbox();
    const id = await startFromIngredient(outbox, hop);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(outbox.create).toHaveBeenCalledTimes(1);
    expect(outbox.create).toHaveBeenCalledWith("recipe", id, 1, ingredientToBody(hop));
    expect(outbox.insertRow).not.toHaveBeenCalled();
  });

  it("rejects when create rejects", async () => {
    const outbox = fakeOutbox(async () => {
      throw new Error("store failed");
    });
    await expect(startFromIngredient(outbox, hop)).rejects.toThrow("store failed");
  });

  it("rejects when there is no outbox", async () => {
    await expect(startFromIngredient(null, hop)).rejects.toThrow();
  });
});
