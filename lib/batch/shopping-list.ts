import { SALTS, withMisc, withWater, type MiscLine, type RecipeBody } from "../recipe/body";
import { NBSP } from "../recipe/fields";
import { HOP_USE_LABEL } from "../recipe/hop-use";
import { SALT_NAME, amount, miscAmount } from "./format";

export type ShoppingAddition = { label: string; amount: string };
export type ShoppingRow = { name: string; amount: string; additions?: ShoppingAddition[] };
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

const shown = (row: { amount: string }) => Number.parseFloat(row.amount) !== 0;

type HopLine = RecipeBody["hops"][number];

const additionLabel = (line: HopLine) => {
  const label = line.use === "firstWort" ? "First wort" : ((HOP_USE_LABEL as Record<string, string>)[line.use] ?? line.use);
  return line.use === "dryHop" ? label : `${label}${NBSP}${line.timeMin}${NBSP}min`;
};

function hopRows(hops: HopLine[]): ShoppingRow[] {
  const byHop = new Map<string, { name: string; total: number; additions: Map<string, { label: string; total: number }> }>();
  for (const line of hops) {
    const id = identity(line);
    const row = byHop.get(id) ?? { name: line.name.trim(), total: 0, additions: new Map() };
    byHop.set(id, row);
    row.total += line.massG;
    const key = `${line.use}|${line.timeMin}`;
    const addition = row.additions.get(key) ?? { label: additionLabel(line), total: 0 };
    row.additions.set(key, addition);
    addition.total += line.massG;
  }
  return [...byHop.values()]
    .filter((row) => row.total > 0)
    .map((row) => {
      const result: ShoppingRow = { name: row.name, amount: amount(row.total, "g", 0) };
      const additions = [...row.additions.values()]
        .filter((addition) => addition.total > 0)
        .map((addition) => ({ label: addition.label, amount: amount(addition.total, "g", 0) }))
        .filter(shown);
      if (additions.length > 1) result.additions = additions;
      return result;
    });
}

export function buildShoppingList(source: RecipeBody): ShoppingList {
  const recipe = withMisc(withWater(source));
  const fermentables = merge(recipe.fermentables, (line) => line.massKg, identity).map((row) => ({ name: row.name, amount: kgOrG(row.total) }));
  const hops = hopRows(recipe.hops);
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
  return list.map((group) => [group.title, ...group.rows.flatMap((row) => [`${row.name}: ${row.amount}`, ...(row.additions ?? []).map((addition) => `  ${addition.label}: ${addition.amount}`)])].join("\n")).join("\n\n");
}
