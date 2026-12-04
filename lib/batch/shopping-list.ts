import { SALTS, type RecipeBody } from "../recipe/body";
import { NBSP } from "../recipe/fields";
import { SALT_NAME, amount } from "./format";

export type ShoppingRow = { name: string; amount: string };
export type ShoppingGroup = { title: string; rows: ShoppingRow[] };
export type ShoppingList = ShoppingGroup[];

type Item = { name: string; ref?: { kind: string; id: string } };

const identity = (line: Item) => (line.ref ? `${line.ref.kind}:${line.ref.id}` : `name:${line.name.trim().toLowerCase()}`);

function merge<T extends Item>(lines: T[], quantity: (line: T) => number): { name: string; total: number }[] {
  const merged = new Map<string, { name: string; total: number }>();
  for (const line of lines) {
    const key = identity(line);
    const row = merged.get(key);
    if (row) row.total += quantity(line);
    else merged.set(key, { name: line.name, total: quantity(line) });
  }
  return [...merged.values()].filter((row) => row.total > 0);
}

const kgOrG = (kg: number) => (kg < 1 ? amount(kg * 1000, "g", 0) : amount(kg, "kg", 2));

export function buildShoppingList(recipe: RecipeBody): ShoppingList {
  const fermentables = merge(recipe.fermentables, (line) => line.massKg).map((row) => ({ name: row.name, amount: kgOrG(row.total) }));
  const hops = merge(recipe.hops, (line) => line.massG).map((row) => ({ name: row.name, amount: amount(row.total, "g", 0) }));
  const yeasts = merge(recipe.yeasts, () => 1).map((row) => ({ name: row.name, amount: `${row.total}${NBSP}${row.total === 1 ? "pack" : "packs"}` }));
  const { mashSalts, spargeSalts } = recipe.water;
  const salts = SALTS.map((salt) => ({ name: SALT_NAME[salt], total: mashSalts[salt] + spargeSalts[salt] }))
    .filter((row) => row.total > 0)
    .map((row) => ({ name: row.name, amount: amount(row.total, "g", 2) }));

  return [
    { title: "Fermentables", rows: fermentables },
    { title: "Hops", rows: hops },
    { title: "Yeast", rows: yeasts },
    { title: "Water salts", rows: salts },
  ].filter((group) => group.rows.length > 0);
}

export function shoppingListText(list: ShoppingList): string {
  return list.map((group) => [group.title, ...group.rows.map((row) => `${row.name}: ${row.amount}`)].join("\n")).join("\n\n");
}
