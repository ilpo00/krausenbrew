import type { RecipeIntent } from "./intent";

export const STOUT: RecipeIntent = {
  name: "Dry stout",
  description: "A dry, roasty Irish-style stout.",
  rationale: "Roasted barley gives the colour and dry roast; flaked barley gives body and head.",
  style: { kind: "text", text: "Irish dry stout" },
  targets: { og: 1.045, ibu: 38, ebc: 70, batchSizeL: 23 },
  boilTimeMin: 60,
  fermentables: [
    { id: "pale-ale-malt", sharePercent: 80, use: "mash" },
    { id: "flaked-barley", sharePercent: 10, use: "mash" },
    { id: "roasted-barley", sharePercent: 10, use: "mash" },
  ],
  hops: [{ id: "east-kent-goldings", role: "boil", timeMin: 60, bitternessPercent: 100 }],
  yeast: "english-ale-dry",
  mashSteps: [{ temperatureC: 66, timeMin: 60 }],
  fermentationSteps: [{ name: "Primary", temperatureC: 19, days: 14 }],
  misc: [],
  clone_of: null,
};

export const PALE_ALE: RecipeIntent = {
  name: "Pale ale",
  description: "A hoppy pale ale.",
  rationale: "Bittering at 60 min, flavour at 15, a warm hop stand and a dry hop.",
  style: { kind: "text", text: "American pale ale" },
  targets: { og: 1.05, ibu: 35, ebc: null, batchSizeL: 23 },
  boilTimeMin: 60,
  fermentables: [
    { id: "pale-ale-malt", sharePercent: 85, use: "mash" },
    { id: "munich-malt-light", sharePercent: 10, use: "mash" },
    { id: "biscuit-malt", sharePercent: 5, use: "mash" },
  ],
  hops: [
    { id: "magnum", role: "boil", timeMin: 60, bitternessPercent: 40 },
    { id: "cascade", role: "boil", timeMin: 15, bitternessPercent: 25 },
    { id: "citra", role: "hopStand", timeMin: 20, temperatureC: 80, bitternessPercent: 35 },
    { id: "citra", role: "dryHop", timeMin: 0, bitternessPercent: 0 },
  ],
  yeast: "clean-american-ale-dry",
  mashSteps: [{ temperatureC: 67, timeMin: 60 }],
  fermentationSteps: [{ name: "Primary", temperatureC: 19, days: 10 }],
  misc: [{ name: "Whirlfloc", amount: 1, unit: "each", stage: "boil", timeMin: 15, notes: "" }],
  clone_of: null,
};

export const LIGHT_LAGER: RecipeIntent = {
  name: "Light lager",
  description: "A crisp, pale lager with a short boil.",
  rationale: "Pilsner malt with a little Vienna; Saaz as a first-wort addition and at flameout.",
  style: { kind: "text", text: "International pale lager" },
  targets: { og: 1.044, ibu: 20, ebc: null, batchSizeL: 23 },
  boilTimeMin: 30,
  fermentables: [
    { id: "pilsner-malt", sharePercent: 90, use: "mash" },
    { id: "vienna-malt", sharePercent: 10, use: "mash" },
  ],
  hops: [
    { id: "saaz", role: "firstWort", timeMin: 0, bitternessPercent: 60 },
    { id: "saaz", role: "hopStand", timeMin: 10, temperatureC: 100, bitternessPercent: 40 },
  ],
  yeast: "czech-pilsner-lager",
  mashSteps: [{ temperatureC: 66, timeMin: 60 }],
  fermentationSteps: [{ name: "Primary", temperatureC: 11, days: 14 }],
  misc: [],
  clone_of: null,
};

export const MISSPELT_MALT: RecipeIntent = {
  ...STOUT,
  fermentables: [
    { id: "pale-ale-malt", sharePercent: 80, use: "mash" },
    { id: "flaked-barley", sharePercent: 10, use: "mash" },
    { id: "roast-barley", sharePercent: 10, use: "mash" },
  ],
};

export const SINGLE_MALT: RecipeIntent = {
  ...PALE_ALE,
  name: "Single malt",
  targets: { og: 1.048, ibu: 30, ebc: 10, batchSizeL: 23 },
  fermentables: [{ id: "pilsner-malt", sharePercent: 100, use: "mash" }],
};

export const DRY_HOP_ONLY: RecipeIntent = {
  ...PALE_ALE,
  name: "Dry hop only",
  targets: { og: 1.05, ibu: 30, ebc: null, batchSizeL: 23 },
  hops: [{ id: "citra", role: "dryHop", timeMin: 0, bitternessPercent: 0 }],
};

export const HOP_AS_YEAST: RecipeIntent = { ...STOUT, yeast: "citra" };

export const UNKNOWN_MALTS: RecipeIntent = {
  ...STOUT,
  fermentables: [{ id: "no-such-malt", sharePercent: 100, use: "mash" }],
};

export const PALE_STOUT: RecipeIntent = { ...STOUT, targets: { ...STOUT.targets, ebc: 3 } };

export const DRY_MASH_LAGER: RecipeIntent = {
  ...PALE_ALE,
  name: "Dry mash lager",
  style: { kind: "text", text: "Vienna lager" },
  yeast: "clean-german-lager",
  mashSteps: [
    { temperatureC: 63, timeMin: 30 },
    { temperatureC: 67, timeMin: 30 },
    { temperatureC: 76, timeMin: 10 },
  ],
};

export const IPA: RecipeIntent = {
  ...PALE_ALE,
  name: "House IPA",
  description: "A clear, golden IPA with a firm, clean finish.",
  rationale: "Pale malt keeps the base simple so the hops lead. Citra goes in late for a bright citrus aroma.",
  style: { kind: "text", text: "American IPA" },
  targets: { og: 1.06, ibu: 55, ebc: null, batchSizeL: 23 },
};

export const BASIC_IPA: RecipeIntent = {
  ...IPA,
  name: "Basic IPA",
  description:
    "A classic American IPA with a bright citrus aroma. The malt stays in the background. The finish is dry and pleasantly bitter. It is best enjoyed fresh. Serve it cool in a tall glass.",
  rationale:
    "Pale malt gives a clean base that lets the hops lead. A little light Munich malt adds a soft bready note without making the beer sweet. Biscuit malt rounds off the middle and keeps the pale base from tasting thin. Magnum is a clean bittering hop that stays out of the way of the aroma. Cascade late in the boil brings grapefruit and flowers. Citra in the whirlpool and in the fermenter adds ripe citrus and a little tropical fruit.",
};

export const FIXTURES: Record<string, RecipeIntent> = {
  "a dry stout": STOUT,
  "a hoppy pale ale": PALE_ALE,
  "a light lager with a 30-minute boil": LIGHT_LAGER,
  "a stout with a misspelt malt": MISSPELT_MALT,
  "a single-malt beer with a colour target": SINGLE_MALT,
  "a bitter beer hopped only in the fermenter": DRY_HOP_ONLY,
  "a stout fermented with a hop": HOP_AS_YEAST,
  "a beer from malts we do not stock": UNKNOWN_MALTS,
  "a stout as pale as water": PALE_STOUT,
  "a Vienna lager mashed with a low first rest": DRY_MASH_LAGER,
  "a basic IPA": BASIC_IPA,
  "an IPA": IPA,
  "a Guinness clone": { ...STOUT, clone_of: "Guinness Draught" },
};
