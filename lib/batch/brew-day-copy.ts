import type { HopUse } from "@krausenbrew/brew-calc";
import type { MiscLine, RecipeBody } from "../recipe/body";
import { withFermentationSteps, withMashSteps, withMisc } from "../recipe/body";

export type StepCopy = { title: string; help: string; how: string[] };

export const STEP_COPY = {
  mashWater: {
    title: "Fill the mash water",
    help: "Measure the water shown into the kettle and start heating it.",
    how: [
      "Stir in any salts listed for this step.",
      "Heat the water to the temperature shown before the grain goes in. It drops to the mash temperature when the grain is added.",
      "Brewers call this the strike water.",
    ],
  },
  grain: {
    title: "Add the grain",
    help: "Pour the crushed grain slowly into the grain basket and stir as you go.",
    how: [
      "Check that the grain basket is seated properly in the kettle.",
      "Add the grain a little at a time.",
      "Break up any dry clumps.",
      "This is called mashing in.",
    ],
  },
  mash: {
    title: "Soak the grain",
    help: "Keep the grain in the water at the temperature shown so its starch turns into sugar.",
    how: [
      "Set the kettle to the temperature shown.",
      "If a mash hop is listed, add it with the grain.",
      "Let the pump run, or stir now and then.",
      "If a time is shown, note when you start and move on once it has passed.",
      "This is the mash.",
    ],
  },
  mashLater: {
    title: "Change the mash temperature",
    help: "Move the kettle to the new temperature shown and keep the grain soaking there.",
    how: [
      "Set the kettle to the temperature shown.",
      "Let the pump run, or stir, while the temperature changes.",
      "If a time is shown, count it from when the kettle reaches the temperature.",
      "This is the next mash step.",
    ],
  },
  mashMisc: {
    title: "Stir the extra into the mash",
    help: "Add the amount shown to the soaking grain and stir it in.",
    how: ["Measure it out.", "Sprinkle it over the grain.", "Stir gently until it is mixed in."],
  },
  boilMiscTimed: {
    title: "Add the extra on time",
    help: "Add this to the boil when the time shown is left before the end.",
    how: [
      "Measure it out before you need it.",
      "The time shown is how long is left in the boil, not how long has passed.",
      "Stir it in with care, as the wort can foam up.",
    ],
  },
  boilMiscUntimed: {
    title: "Add the extra to the boil",
    help: "Add this while the wort is boiling, following any note shown with it.",
    how: [
      "Measure it out before you start.",
      "No time is set, so add it at any point in the boil unless the note says otherwise.",
    ],
  },
  whirlpoolMisc: {
    title: "Add the extra after the boil",
    help: "Stir this into the hot wort once the heat is off.",
    how: [
      "Turn the heating off first.",
      "Add the amount shown.",
      "Stir to make a gentle swirl.",
      "This is a whirlpool addition.",
    ],
  },
  fermentationMisc: {
    title: "Add the extra to the fermenter",
    help: "Add this to the beer while it ferments, following any note shown with it.",
    how: [
      "Clean and sanitise anything that will touch the beer.",
      "Keep the fermenter open only as long as you need to.",
    ],
  },
  packagingMisc: {
    title: "Add the extra at packaging",
    help: "Add this when you move the finished beer into bottles or a keg.",
    how: [
      "Clean and sanitise anything that will touch the beer.",
      "Measure it out carefully.",
      "Mix it in gently without splashing the beer.",
    ],
  },
  sparge: {
    title: "Rinse the grain",
    help: "Lift the grain basket and pour the rinse water slowly over the grain.",
    how: [
      "Heat the rinse water beforehand and stir in any salts listed for it.",
      "Lift the basket and rest it on its supports so it can drain.",
      "Pour a jug at a time, evenly over the top.",
      "Let it drip until it nearly stops, then take the basket away.",
      "This is the sparge. It washes out sugar the grain is still holding.",
    ],
  },
  preBoil: {
    title: "Check the kettle before the boil",
    help: "Check that the kettle holds about the volume shown before the boil starts.",
    how: [
      "Stir the wort, the sweet liquid from the grain, then read the volume.",
      "Take a sample, let it cool and measure its gravity, which shows how much sugar it holds.",
      "Record the reading on the batch page.",
      "These are the pre-boil volume and gravity.",
    ],
  },
  firstWort: {
    title: "Add the early hops",
    help: "Add these hops to the wort before it starts to boil.",
    how: [
      "Make sure the grain basket is out first.",
      "Drop the hops in and leave them there through the boil.",
      "This is called first wort hopping.",
    ],
  },
  boilHop: {
    title: "Add the hops to the boil",
    help: "Add these hops when the time shown is left before the end of the boil.",
    how: [
      "Weigh them before you need them.",
      "The time shown is how long is left in the boil, not how long has passed.",
      "Sprinkle them in slowly, as the wort can foam up.",
    ],
  },
  hopStand: {
    title: "Steep the hops off the boil",
    help: "Turn the heat off and let these hops sit in the hot wort.",
    how: [
      "Cool the wort to the temperature shown before adding the hops.",
      "Stir gently to make a swirl.",
      "Leave them for the time shown before you start chilling.",
      "This is a hop stand, or whirlpool addition.",
    ],
  },
  dryHop: {
    title: "Add hops to the fermenter",
    help: "Add these hops to the beer at the end of primary fermentation.",
    how: [
      "Wait until primary, the main fermentation, is ending.",
      "Sanitise anything that will touch the beer.",
      "Add the hops and close the fermenter again.",
      "This is called dry hopping.",
    ],
  },
  extract: {
    title: "Stir in the extract",
    help: "Stir the extract into the hot wort until it has all dissolved.",
    how: [
      "Turn the heating off so nothing catches on the bottom.",
      "Tip it in slowly while stirring.",
      "Turn the heating back on once nothing sits on the bottom.",
      "Extract is sugar already taken from malt, sold as syrup or powder.",
    ],
  },
  boil: {
    title: "Boil the wort",
    help: "Bring the wort to a rolling boil and keep it there for the time shown.",
    how: [
      "Take the grain basket out before the boil.",
      "Watch the kettle as it starts to boil, because it can foam over.",
      "Leave the lid off.",
      "Note when the boil starts, as hop times count back from the end.",
    ],
  },
  lateFermentable: {
    title: "Stir in the late sugar",
    help: "Stir this into the wort once the boil has finished and the heat is off.",
    how: [
      "Turn the heating off.",
      "Add it slowly while stirring, until it has dissolved.",
      "Brewers call this adding at flameout.",
    ],
  },
  chill: {
    title: "Chill the wort",
    help: "Cool the wort as quickly as you can and move it into the fermenter.",
    how: [
      "Clean and sanitise the chiller, tap, hose and fermenter.",
      "Run the chiller until the wort is cool enough for the yeast.",
      "Move the wort into the fermenter once it reaches the temperature shown.",
      "Keep anything unsanitised away from the cooled wort.",
    ],
  },
  recordOg: {
    title: "Measure the sugar in the wort",
    help: "Measure the gravity of the cooled wort and record it on the batch page.",
    how: [
      "Take a sample into a clean jar.",
      "Read it with a hydrometer or a refractometer.",
      "Compare the reading with the expected figure shown.",
      "This is the original gravity.",
    ],
  },
  pitch: {
    title: "Pitch the yeast",
    help: "Add the yeast to the cooled wort in the fermenter and close the lid.",
    how: [
      "Check that the wort has cooled to the temperature shown.",
      "Sanitise the packet and scissors before opening it.",
      "Sprinkle or pour the yeast in.",
      "Fit the airlock.",
      "Pitching means adding the yeast.",
    ],
  },
  fermentationStep: {
    title: "Keep the fermenter steady",
    help: "Keep the fermenter at the temperature shown for the days shown.",
    how: [
      "Put the fermenter somewhere the temperature stays even.",
      "When the temperature changes, let it move gradually.",
      "Leave the lid closed.",
    ],
  },
} satisfies Record<string, StepCopy>;

type StepKind = keyof typeof STEP_COPY;

const FIXED_KINDS = new Map<string, StepKind>([
  ["mash-water", "mashWater"],
  ["grain", "grain"],
  ["mash", "mash"],
  ["sparge", "sparge"],
  ["pre-boil", "preBoil"],
  ["grain-extract", "extract"],
  ["boil", "boil"],
  ["chill", "chill"],
  ["record-og", "recordOg"],
  ["pitch", "pitch"],
]);

const HOP_KINDS: Record<HopUse, StepKind | undefined> = {
  mash: undefined,
  firstWort: "firstWort",
  boil: "boilHop",
  hopStand: "hopStand",
  dryHop: "dryHop",
};

function miscKind(line: MiscLine): StepKind {
  switch (line.stage) {
    case "mash":
      return "mashMisc";
    case "boil":
      return line.timeMin === null ? "boilMiscUntimed" : "boilMiscTimed";
    case "whirlpool":
      return "whirlpoolMisc";
    case "fermentation":
      return "fermentationMisc";
    case "packaging":
      return "packagingMisc";
  }
}

function stepKind(id: string, recipe: RecipeBody): StepKind | undefined {
  const fixed = FIXED_KINDS.get(id);
  if (fixed !== undefined) return fixed;
  if (withMashSteps(recipe).mashSteps.slice(1).some((step) => id === `mash-${step.id}`)) return "mashLater";
  const hop = recipe.hops.find((line) => id === `hop-${line.id}`);
  if (hop) return HOP_KINDS[hop.use];
  const misc = withMisc(recipe).misc.find((line) => id === `misc-${line.id}`);
  if (misc) return miscKind(misc);
  if (recipe.fermentables.some((line) => line.use === "late" && id === `late-${line.id}`)) return "lateFermentable";
  if (withFermentationSteps(recipe).fermentationSteps.some((step) => id === `ferm-${step.id}`)) return "fermentationStep";
  return undefined;
}

export function stepCopy(id: string, recipe: RecipeBody): StepCopy | undefined {
  const kind = stepKind(id, recipe);
  return kind === undefined ? undefined : STEP_COPY[kind];
}
