import type { OwnIngredient, OwnStyle } from "./repository";

export function searchOwn<T extends OwnIngredient | OwnStyle>(items: readonly T[], query: string): T[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...items];
  return items.filter((item) => {
    const group = "kind" in item ? item.kind : "style";
    return [item.name, group].some((text) => text.toLowerCase().includes(needle));
  });
}
