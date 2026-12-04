import { SALTS, withMisc, withWater, type MiscLine, type RecipeBody } from "../recipe/body";
import { NBSP } from "../recipe/fields";
import { SALT_NAME, amount, miscAmount } from "./format";

export type ShoppingRow = { name: string; amount: string };
export type ShoppingGroup = { title: string; rows: ShoppingRow[] };
export type ShoppingList = ShoppingGroup[];

type Item = { name: string; ref?: { kind: string; id: string } };

const identity = (line: Item) => (line.ref ? `${line.ref.kind}:${line.ref.id}` : `name:${line.name.trim().toLowerCase()}`);

function merge<T extends { name: string }>(
  lines: T[],
  quantity: (line: T) => number,
  key: (line: T) => string,
): { name: string; total: number; line: T }[] {
  const merged = new Map<string, { name: string; total: number; line: T }>();
  for (const line of lines) {
    const id = key(line);
    const row = merged.get(id);
    if (row) row.total += quantity(line);
    else merged.set(id, { name: line.name.trim(), total: quantity(line), line });
  }
  return [...merged.values()].filter((row) => row.total > 0);
}

const kgOrG = (kg: number) => {
  const grams = Math.round(kg * 1000);
  return grams < 1000 ? amount(grams, "g", 0) : amount(kg, "kg", 2);
};

const shown = (row: ShoppingRow) => Number.parseFloat(row.amount) !== 0;

export function buildShoppingList(source: RecipeBody): ShoppingList {
  const recipe = withMisc(withWater(source));
  const fermentables = merge(recipe.fermentables, (line) => line.massKg, identity).map((row) => ({ name: row.name, amount: kgOrG(row.total) }));
  const hops = merge(recipe.hops, (line) => line.massG, identity).map((row) => ({ name: row.name, amount: amount(row.total, "g", 0) }));
  const yeasts = merge(recipe.yeasts, () => 1, identity).map((row) => ({ name: row.name, amount: `${row.total}${NBSP}${row.total === 1 ? "pack" : "packs"}` }));
  const { mashSalts, spargeSalts } = recipe.water;
  const salts = SALTS.map((salt) => ({ name: SALT_NAME[salt], total: mashSalts[salt] + spargeSalts[salt] }))
    .filter((row) => row.total > 0)
    .map((row) => ({ name: row.name, amount: amount(row.total, "g", 2) }));

  const miscKey = (line: MiscLine) => `${line.name.trim().toLowerCase()}|${line.unit}`;
  const misc = merge(recipe.misc, (line) => line.amount, miscKey).map((row) => ({
    name: row.name,
    amount: miscAmount(row.total, row.line.unit),
  }));
  return [
    { title: "Fermentables", rows: fermentables.filter(shown) },
    { title: "Hops", rows: hops.filter(shown) },
    { title: "Yeast", rows: yeasts },
    { title: "Water salts", rows: salts.filter(shown) },
    { title: "Misc", rows: misc },
  ].filter((group) => group.rows.length > 0);
}

export function shoppingListText(list: ShoppingList): string {
  return list.map((group) => [group.title, ...group.rows.map((row) => `${row.name}: ${row.amount}`)].join("\n")).join("\n\n");
}
