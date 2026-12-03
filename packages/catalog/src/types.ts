import type { Fermentable, Hop, Yeast } from "@krausenbrew/brew-calc";

export type IngredientType = "fermentable" | "hop" | "yeast";

export interface Provenance {
  source_name: string;
  source_url: string;
  retrieved_at: string;
  basis: string;
  verified: boolean;
}

interface Described extends Provenance {
  id: string;
  name: string;
  description: string;
}

export interface CatalogFermentable extends Described, Pick<Fermentable, "potentialPpg" | "colourLovibond" | "fermentable"> {
  category: string;
}

export interface CatalogHop extends Described, Pick<Hop, "alphaAcidPercent"> {
  alphaMinPercent: number;
  alphaMaxPercent: number;
  purpose: string;
}

export interface CatalogYeast extends Described, Pick<Yeast, "attenuation"> {
  attenuationMin: number;
  attenuationMax: number;
  kind: string;
  form: string;
}

export type CatalogItem =
  | ({ type: "fermentable" } & CatalogFermentable)
  | ({ type: "hop" } & CatalogHop)
  | ({ type: "yeast" } & CatalogYeast);
