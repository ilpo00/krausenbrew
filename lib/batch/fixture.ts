import { fermentables, hops, yeasts } from "@krausenbrew/catalog";
import { PRESET } from "../equipment/preset";
import { addLine, newLine, type Line } from "../recipe/edit";
import { newRecipeBody, type RecipeBody } from "../recipe/body";
import type { EquipmentOption } from "../recipe/repository";
import type { WaterProfileOption } from "../recipe/water";

export const EQUIPMENT: EquipmentOption[] = [{ id: "e1", name: "Brew Monk 30 L", body: PRESET }];

export const WATER: WaterProfileOption[] = [
  { id: "w1", name: "Tap", body: { calciumPpm: 50, magnesiumPpm: 10, sodiumPpm: 15, chloridePpm: 30, sulfatePpm: 40, bicarbonatePpm: 122 } },
  { id: "w2", name: "Target", body: { calciumPpm: 100, magnesiumPpm: 5, sodiumPpm: 10, chloridePpm: 60, sulfatePpm: 150, bicarbonatePpm: 20 } },
];

export function recipe(): RecipeBody {
  const malt = newLine({ type: "fermentable", ...fermentables[0] }, "f1", 60);
  const hop = newLine({ type: "hop", ...hops[0] }, "h1", 60);
  const yeast = newLine({ type: "yeast", ...yeasts[0] }, "y1", 60);
  let next: RecipeBody = { ...newRecipeBody("Pale ale"), equipmentProfileId: "e1" };
  next = addLine(next, "fermentables", { ...malt, massKg: 5 } as Line);
  next = addLine(next, "hops", { ...hop, massG: 30 } as Line);
  next = addLine(next, "yeasts", yeast);
  return { ...next, water: { ...next.water, sourceProfileId: "w1", targetProfileId: "w2" } };
}
