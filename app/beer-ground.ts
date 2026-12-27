import { ebcToSrm } from "@krausenbrew/brew-calc";
import type { CSSProperties } from "react";
import { beerColour, beerTone } from "../lib/recipe/workbench";

export function beerGround(ebc: number | null) {
  if (ebc === null) return {};
  const srm = ebcToSrm(ebc);
  return { "data-beer": beerTone(srm), style: { "--v2-beer": beerColour(srm) } as CSSProperties };
}
