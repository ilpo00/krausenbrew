export type Selections = {
  dryHop?: "in" | "out";
  strength?: "lighter" | "stronger";
  bitterness?: "softer" | "firmer";
  body?: "lighter" | "fuller";
};

export type SelectionId = keyof Selections;
export type SelectionChoices = Partial<Record<SelectionId, string>>;

type Option = { value: string; label: string };
export type ShownSelection = { id: SelectionId; label: string; help?: string; options: readonly Option[]; value: string };

export const SHORTCUTS = [
  { label: "Pale ale", text: "a pale ale" },
  { label: "IPA", text: "an IPA" },
  { label: "Hazy IPA", text: "a hazy IPA" },
  { label: "Lager", text: "a lager" },
  { label: "Stout", text: "a stout" },
  { label: "Wheat beer", text: "a wheat beer" },
] as const;

export const CHOICE_SENTENCES: { [Id in SelectionId]: Record<NonNullable<Selections[Id]>, string> } = {
  dryHop: {
    in: "Dry hop this beer: include at least one dryHop line.",
    out: "Do not dry hop this beer: give no dryHop line, name no fermentation step after dry hopping and do not mention dry hopping.",
  },
  strength: {
    lighter: "Make it lighter in alcohol than is typical for the style.",
    stronger: "Make it stronger in alcohol than is typical for the style.",
  },
  bitterness: {
    softer: "Make the bitterness softer than is typical for the style.",
    firmer: "Make the bitterness firmer than is typical for the style.",
  },
  body: {
    lighter: "Make the body lighter than is typical for the style.",
    fuller: "Make the body fuller than is typical for the style.",
  },
};

const TYPICAL = "typical";
const MIN_TEXT = 3;
const MAX_SELECTIONS = 3;

const CONTROLS: Record<SelectionId, Pick<ShownSelection, "label" | "help" | "options">> = {
  dryHop: {
    label: "Dry hop",
    help: "Hops added during fermentation for more aroma.",
    options: [
      { value: "in", label: "In" },
      { value: "out", label: "Out" },
    ],
  },
  strength: {
    label: "Strength",
    options: [
      { value: "lighter", label: "Lighter" },
      { value: TYPICAL, label: "Typical" },
      { value: "stronger", label: "Stronger" },
    ],
  },
  bitterness: {
    label: "Bitterness",
    options: [
      { value: "softer", label: "Softer" },
      { value: TYPICAL, label: "Typical" },
      { value: "firmer", label: "Firmer" },
    ],
  },
  body: {
    label: "Body",
    options: [
      { value: "lighter", label: "Lighter" },
      { value: TYPICAL, label: "Typical" },
      { value: "fuller", label: "Fuller" },
    ],
  },
};

const words = (...phrases: string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${phrases.join("|").replaceAll(" ", "[\\s-]+")})s?(?![\\p{L}\\p{N}])`, "iu");

const NEIPA = words("neipa");
const HAZY = words("hazy", "juicy", "new england");
const PALE = words("ipa", "india pale ale", "pale ale", "apa");
const DARK = words("stout", "porter");
const LAGER = words("lager", "pils", "pilsner", "pilsener", "helles", "märzen", "bock", "doppelbock", "schwarzbier");
const WHEAT = words("wheat", "weizen", "hefeweizen", "weissbier", "witbier");
const HOPPY = words("hoppy");

const DRY_HOP = "dry[\\s-]*hop(?:s|ped|ping)?(?![\\p{L}\\p{N}])";
const DRY_HOP_MENTION = new RegExp(`(?<![\\p{L}\\p{N}])${DRY_HOP}`, "iu");
const DRY_HOP_RULED_OUT = new RegExp(`(?<![\\p{L}\\p{N}])(?:no|not|without)[\\s-]+(?:(?:any|a|the|be)\\s+)?${DRY_HOP}`, "iu");

export type StyleFamily = {
  id: "hazy-ipa" | "pale-ipa" | "dark" | "lager" | "wheat" | "hoppy" | "unrecognised";
  selections: SelectionId[];
  dryHopFamily: string;
};

const HOPPY_SELECTIONS: SelectionId[] = ["dryHop", "strength", "bitterness"];

export function styleFamily(text: string): StyleFamily {
  if (NEIPA.test(text) || (HAZY.test(text) && PALE.test(text))) {
    return { id: "hazy-ipa", selections: HOPPY_SELECTIONS, dryHopFamily: "hazy-ipa" };
  }
  if (PALE.test(text)) return { id: "pale-ipa", selections: HOPPY_SELECTIONS, dryHopFamily: "pale-ipa" };
  if (DARK.test(text)) return { id: "dark", selections: ["strength", "body"], dryHopFamily: "dark-stout" };
  if (LAGER.test(text)) return { id: "lager", selections: ["strength", "bitterness"], dryHopFamily: "light-lager" };
  if (WHEAT.test(text)) return { id: "wheat", selections: ["strength", "body"], dryHopFamily: "pale-ipa" };
  if (HOPPY.test(text)) return { id: "hoppy", selections: HOPPY_SELECTIONS, dryHopFamily: "pale-ipa" };
  return { id: "unrecognised", selections: ["strength", "bitterness"], dryHopFamily: "pale-ipa" };
}

export function shownSelections(text: string, choices: SelectionChoices = {}): ShownSelection[] {
  if (text.trim().length < MIN_TEXT) return [];
  const { selections } = styleFamily(text);
  const ids = new Set<SelectionId>(DRY_HOP_MENTION.test(text) ? ["dryHop", ...selections] : selections);
  const dryHopDefault = DRY_HOP_RULED_OUT.test(text) ? "out" : "in";
  return [...ids]
    .slice(0, MAX_SELECTIONS)
    .map((id) => ({ id, ...CONTROLS[id], value: choices[id] ?? (id === "dryHop" ? dryHopDefault : TYPICAL) }));
}

export function selectionsToSend(text: string, choices: SelectionChoices): Selections {
  return Object.fromEntries(
    shownSelections(text, choices)
      .filter(({ value }) => value !== TYPICAL)
      .map(({ id, value }) => [id, value]),
  );
}

export function choiceSentences(selections: Selections): string[] {
  return Object.entries(selections).map(([id, value]) => (CHOICE_SENTENCES[id as SelectionId] as Record<string, string>)[value]);
}
