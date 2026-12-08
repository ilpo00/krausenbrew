import { LIGHT_LAGER, PALE_ALE, STOUT } from "../fixtures";
import type { RecipeIntent } from "../intent";
import type { GenerateReferences } from "../model";

export type EvalPrompt = {
  id: string;
  prompt: string;
  references?: GenerateReferences;
  expect: { outcome: "draft" | "refuse"; clone: boolean };
  fake: { first: unknown; retry?: unknown };
};

const draft = { outcome: "draft", clone: false } as const;
const clone = { outcome: "draft", clone: true } as const;

const PILS: RecipeIntent = {
  ...LIGHT_LAGER,
  name: "German pils",
  style: { kind: "text", text: "German pils" },
  targets: { og: 1.048, ibu: 32, ebc: null, batchSizeL: 23 },
  boilTimeMin: 90,
  fermentables: [{ id: "pilsner-malt", sharePercent: 100, use: "mash" }],
  hops: [
    { id: "hallertau-mittelfr-h", role: "boil", timeMin: 60, bitternessPercent: 85 },
    { id: "hallertau-mittelfr-h", role: "hopStand", timeMin: 10, temperatureC: 95, bitternessPercent: 15 },
  ],
  yeast: "clean-german-lager",
  fermentationSteps: [{ name: "Primary", temperatureC: 10, days: 21 }],
};

const BITTER: RecipeIntent = {
  ...STOUT,
  name: "Best bitter",
  style: { kind: "text", text: "Best bitter" },
  targets: { og: 1.04, ibu: 32, ebc: 22, batchSizeL: 23 },
  fermentables: [
    { id: "english-pale-ale-malt", sharePercent: 92, use: "mash" },
    { id: "crystal-malt-40-l", sharePercent: 8, use: "mash" },
  ],
  hops: [
    { id: "east-kent-goldings", role: "boil", timeMin: 60, bitternessPercent: 75 },
    { id: "fuggle", role: "boil", timeMin: 15, bitternessPercent: 25 },
  ],
};

const WEISSBIER: RecipeIntent = {
  ...LIGHT_LAGER,
  name: "Munich hefeweizen",
  style: { kind: "text", text: "Weissbier" },
  targets: { og: 1.05, ibu: 13, ebc: 9, batchSizeL: 23 },
  boilTimeMin: 60,
  fermentables: [
    { id: "wheat-malt", sharePercent: 55, use: "mash" },
    { id: "pilsner-malt", sharePercent: 35, use: "mash" },
    { id: "munich-malt-light", sharePercent: 10, use: "mash" },
  ],
  hops: [{ id: "magnum", role: "boil", timeMin: 60, bitternessPercent: 100 }],
  yeast: "german-wheat-ale",
  fermentationSteps: [{ name: "Primary", temperatureC: 18, days: 10 }],
  clone_of: "Paulaner Hefe-Weissbier Naturtrüb",
};

const LEFTOVER_APA: RecipeIntent = {
  ...PALE_ALE,
  name: "Freezer pale ale",
  hops: [
    { id: "magnum", role: "boil", timeMin: 60, bitternessPercent: 50 },
    { id: "cascade", role: "boil", timeMin: 10, bitternessPercent: 25 },
    { id: "mosaic", role: "hopStand", timeMin: 20, temperatureC: 80, bitternessPercent: 25 },
    { id: "citra", role: "dryHop", timeMin: 0, bitternessPercent: 0 },
  ],
};

const NEIPA: RecipeIntent = {
  ...PALE_ALE,
  name: "Hazy IPA",
  style: { kind: "text", text: "Hazy IPA" },
  targets: { og: 1.062, ibu: 40, ebc: null, batchSizeL: 23 },
  fermentables: [
    { id: "pale-ale-malt", sharePercent: 80, use: "mash" },
    { id: "flaked-oats", sharePercent: 12, use: "mash" },
    { id: "wheat-malt", sharePercent: 8, use: "mash" },
  ],
  hops: [
    { id: "magnum", role: "boil", timeMin: 60, bitternessPercent: 40 },
    { id: "citra", role: "hopStand", timeMin: 20, temperatureC: 80, bitternessPercent: 60 },
    { id: "mosaic", role: "dryHop", timeMin: 0, bitternessPercent: 0 },
  ],
};

export const EVAL_PROMPTS: EvalPrompt[] = [
  { id: "american-pale-ale", prompt: "A 23 L American pale ale with a citrusy late hop.", expect: draft, fake: { first: PALE_ALE } },
  { id: "german-pils", prompt: "Design a 23 L German Pils: crisp, dry, properly bitter, brilliantly pale.", expect: draft, fake: { first: PILS } },
  { id: "english-bitter", prompt: "A session English best bitter with Goldings and Fuggles.", expect: draft, fake: { first: BITTER } },
  { id: "irish-dry-stout", prompt: "A dry, roasty Irish stout.", expect: draft, fake: { first: STOUT } },
  {
    id: "guinness-clone",
    prompt: "A clone of Guinness Draught.",
    expect: clone,
    fake: { first: { ...STOUT, name: "Draught stout", targets: { og: 1.04, ibu: 40, ebc: 80, batchSizeL: 23 }, clone_of: "Guinness Draught" } },
  },
  {
    id: "paulaner-hefe-clone",
    prompt: "Design a 23 L clone of Paulaner Hefe-Weissbier Naturtrüb. Get as close to the commercial beer as you can.",
    expect: clone,
    fake: { first: WEISSBIER },
  },
  {
    id: "leftover-hops-apa",
    prompt: "An American pale ale using only the hops in my freezer.",
    references: {
      ingredients: [
        { id: "citra", maxG: 40 },
        { id: "mosaic", maxG: 30 },
        { id: "magnum", maxG: 25 },
        { id: "cascade", maxG: 60 },
      ],
    },
    expect: draft,
    fake: { first: LEFTOVER_APA },
  },
  {
    id: "low-alcohol-ale",
    prompt: "A 2.5 % table beer that still tastes of something.",
    expect: draft,
    fake: {
      first: {
        ...PALE_ALE,
        name: "Table beer",
        targets: { og: 1.028, ibu: 22, ebc: null, batchSizeL: 23 },
        mashSteps: [{ temperatureC: 70, timeMin: 45 }],
      },
    },
  },
  {
    id: "west-coast-ipa",
    prompt: "A bitter, resinous West Coast IPA.",
    expect: draft,
    fake: {
      first: {
        ...PALE_ALE,
        name: "West Coast IPA",
        style: { kind: "text", text: "American IPA" },
        targets: { og: 1.064, ibu: 65, ebc: null, batchSizeL: 23 },
        hops: [
          { id: "columbus", role: "boil", timeMin: 60, bitternessPercent: 60 },
          { id: "centennial", role: "boil", timeMin: 10, bitternessPercent: 20 },
          { id: "simcoe", role: "hopStand", timeMin: 20, temperatureC: 85, bitternessPercent: 20 },
          { id: "simcoe", role: "dryHop", timeMin: 0, bitternessPercent: 0 },
        ],
      },
    },
  },
  {
    id: "kolsch",
    prompt: "A Kölsch to drink cold in the garden.",
    expect: draft,
    fake: {
      first: {
        ...PILS,
        name: "Kölsch",
        style: { kind: "text", text: "Kölsch" },
        targets: { og: 1.046, ibu: 24, ebc: null, batchSizeL: 23 },
        boilTimeMin: 60,
        fermentables: [
          { id: "pilsner-malt", sharePercent: 90, use: "mash" },
          { id: "vienna-malt", sharePercent: 10, use: "mash" },
        ],
        hops: [{ id: "perle", role: "boil", timeMin: 60, bitternessPercent: 100 }],
        yeast: "k-lsch-and-altbier-ale",
        fermentationSteps: [{ name: "Primary", temperatureC: 15, days: 14 }],
      },
    },
  },
  {
    id: "hazy-ipa-retry",
    prompt: "A juicy hazy IPA dry hopped with Mosaic.",
    expect: draft,
    fake: {
      first: { ...NEIPA, hops: NEIPA.hops.map((hop) => (hop.role === "dryHop" ? { ...hop, id: "mosiac" } : hop)) },
      retry: NEIPA,
    },
  },
  {
    id: "impossible-lager",
    prompt: "A 30 % ABV lager brewed at 5 L.",
    expect: { outcome: "refuse", clone: false },
    fake: { first: { ...LIGHT_LAGER, name: "Impossible lager", targets: { og: 1.25, ibu: 20, ebc: null, batchSizeL: 5 } } },
  },
];
