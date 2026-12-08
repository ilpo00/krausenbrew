import type { Numbers } from "../../../lib/recipe/calc";
import { format, type FitKey } from "../../../lib/recipe/style-fit";
import { TEXT, withUnit } from "./messages";

export type NumberRow = { id: string; label: string; value: string | null; fit: FitKey | null; note?: string };

const litres = (value: number) => withUnit(value.toFixed(1), "L");

export function numberRows(numbers: Numbers | null): NumberRow[] {
  const show = (value: (n: Numbers) => string) => (numbers ? value(numbers) : null);
  return [
    { id: "og", label: "Original gravity", value: show((n) => format("og", n.og)), fit: "og" },
    { id: "fg", label: TEXT.fgLabel, value: show((n) => format("fg", n.fg)), fit: "fg", note: TEXT.fgNote },
    { id: "abv", label: "Alcohol by volume", value: show((n) => withUnit(format("abv", n.abv), "%")), fit: "abv" },
    { id: "ibu", label: "Bitterness", value: show((n) => withUnit(format("ibu", n.ibu), "IBU")), fit: "ibu" },
    { id: "ebc", label: "Colour", value: show((n) => withUnit(format("ebc", n.ebc), "EBC")), fit: "ebc" },
    { id: "pre-boil", label: "Pre-boil volume", value: show((n) => litres(n.preBoilL)), fit: null },
    { id: "post-boil", label: "Post-boil volume", value: show((n) => litres(n.postBoilL)), fit: null },
    { id: "mash", label: "Mash volume", value: show((n) => litres(n.mashL)), fit: null },
    { id: "sparge", label: "Sparge volume", value: show((n) => litres(n.spargeL)), fit: null },
  ];
}
