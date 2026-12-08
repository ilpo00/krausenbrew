import { catalog, fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { describe, expect, it, vi } from "vitest";
import { newRecipeBody } from "./body";
import { newLine } from "./edit";
import { ingredientToBody, startFromIngredient } from "./start-ingredient";

const LIST = { fermentable: "fermentables", hop: "hops", yeast: "yeasts" } as const;
const cases = catalog.map((item) => [`${item.type}/${item.id}`, item] as const);
const hop = catalog.find((item) => item.type === "hop")!;
const fermentable = catalog.find((item) => item.type === "fermentable")!;
const yeast = catalog.find((item) => item.type === "yeast")!;

function fakeOutbox(create: () => Promise<void> = async () => {}, insertRow: () => Promise<void> = async () => {}) {
  const calls: string[] = [];
  return {
    calls,
    create: vi.fn(async () => {
      calls.push("create");
      await create();
    }),
    insertRow: vi.fn<(...args: unknown[]) => Promise<void>>(async () => {
      calls.push("insertRow");
      await insertRow();
    }),
  };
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
  });

  it("queues one ingredient_started row for a hop after create, waiting on the new recipe", async () => {
    const outbox = fakeOutbox();
    const id = await startFromIngredient(outbox, hop);
    expect(outbox.calls).toEqual(["create", "insertRow"]);
    const [table, rowId, row, after] = outbox.insertRow.mock.calls[0] as [string, string, Record<string, unknown>, unknown];
    expect(table).toBe("client_event");
    expect(rowId).not.toBe(id);
    expect(row).toEqual({
      kind: "ingredient_started",
      subject_table: "recipe",
      subject_id: id,
      payload: { kind: "hop", id: hop.id },
      occurred_at: expect.any(String),
    });
    expect(new Date(row.occurred_at as string).toISOString()).toBe(row.occurred_at);
    expect(after).toEqual({ table: "recipe", id });
  });

  it("records a fermentable as malt", async () => {
    const outbox = fakeOutbox();
    const id = await startFromIngredient(outbox, fermentable);
    expect(outbox.insertRow).toHaveBeenCalledTimes(1);
    expect(outbox.insertRow.mock.calls[0][2]).toMatchObject({ subject_id: id, payload: { kind: "malt", id: fermentable.id } });
  });

  it("queues no event for a yeast", async () => {
    const outbox = fakeOutbox();
    await startFromIngredient(outbox, yeast);
    expect(outbox.create).toHaveBeenCalledTimes(1);
    expect(outbox.insertRow).not.toHaveBeenCalled();
  });

  it("rejects and queues no event when create rejects", async () => {
    const outbox = fakeOutbox(async () => {
      throw new Error("store failed");
    });
    await expect(startFromIngredient(outbox, hop)).rejects.toThrow("store failed");
    expect(outbox.insertRow).not.toHaveBeenCalled();
  });

  it("still returns the new id when insertRow rejects", async () => {
    const outbox = fakeOutbox(undefined, async () => {
      throw new Error("row failed");
    });
    const id = await startFromIngredient(outbox, hop);
    expect(outbox.create).toHaveBeenCalledWith("recipe", id, 1, ingredientToBody(hop));
    expect(outbox.insertRow).toHaveBeenCalledTimes(1);
  });

  it("rejects when there is no outbox", async () => {
    await expect(startFromIngredient(null, hop)).rejects.toThrow();
  });
});
