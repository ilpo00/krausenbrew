import { DEFAULT_MASH_TIME_MIN, FERMENTATION_NAME_MAX, FERMENTATION_STEPS_MAX, MASH_STEPS_MAX, MISC_MAX_LINES, MISC_NAME_MAX, MISC_NOTES_MAX } from "../../../lib/recipe/body";
import { NBSP } from "../../../lib/recipe/fields";
import type { DocStatus } from "../../../lib/outbox/types";

const percent = (fraction: number) => `${Math.round(fraction * 100)} %`;

export const TEXT = {
  saved: "Saved",
  saving: "Saving…",
  localOnly: "Saved on this computer. Will sync when online",
  authRequired: "Saved on this computer.",
  signIn: "Sign in to sync",
  reauthTitle: "Sign in to sync your changes",
  reauthSaved: "Your changes are saved on this computer. Sign in to send them.",
  reauthGoogle: "Google leaves this page and returns to your recipes list. Open this recipe again to send your changes.",
  reauthOtherAccount:
    "You're signed in to a different account. This recipe's unsent changes belong to another account and can't be sent from this one. Sign in with the account you were using.",
  reauthClose: "Close",
  noLocalStore: "This browser can't save drafts. Changes are only safe once they show Saved",
  notFound: "We couldn't find this recipe.",
  loadFailed: "Couldn't load this recipe. Reload the page to try again.",
  notConnected: "This app isn't connected to its database, so recipes can't open here.",
  opening: "Opening your recipe…",
  lockedNotice: "This recipe is open for editing in another tab. Changes made there may not show here until you take over.",
  lockedNoRecipe: "This recipe is open in another tab. Take over to see it here.",
  lockedTakeOver: "Open in another tab: edit here instead",
  lockedAsking: "Asking the other tab to hand over…",
  lockedRefused: "The other tab has a change it hasn't saved yet. Keep it open, and try again once it shows Saved.",
  lockedSlow: "The other tab hasn't handed over yet. If it shows Saved, close it and this tab will switch to editing. If it doesn't, keep it open so its change isn't lost.",
  brewReadOnly: "Edit this recipe in this tab to brew it.",
  noEquipment: "Set up your equipment to see the numbers.",
  noEquipmentLink: "Go to equipment",
  fgLabel: "Final gravity (estimate)",
  attenuationLine: (effective: number, yeast: number, mashC: number | null) =>
    `Attenuation ${percent(effective)} (yeast ${percent(yeast)}${mashC === null ? "" : `, mash at ${mashC} °C`})`,
  attenuationHint: (effective: number, yeast: number, mashC: number, centreC: number) =>
    `The ${mashC} °C mash step ferments the wort ${effective > yeast ? "further" : "less far"} than the yeast's own ${percent(yeast)}. A lowest step near ${centreC} °C gives the yeast's own figure.`,
  fgNote: "Final gravity is an estimate that follows your mash steps.",
  mashTitle: "Mash steps",
  mashAdd: "Add step",
  mashLast: "A recipe needs at least one mash step",
  mashMax: `A recipe can have at most ${MASH_STEPS_MAX} mash steps`,
  mashFirst: "This is the first step",
  mashFinal: "This is the last step",
  mashTimeHint: `An empty first step shows ${DEFAULT_MASH_TIME_MIN} min on brew day. Other empty steps have no set time.`,
  fermentationTitle: "Fermentation",
  fermentationAdd: "Add step",
  fermentationEmpty: "No fermentation steps yet.",
  fermentationMax: `A recipe can have at most ${FERMENTATION_STEPS_MAX} fermentation steps`,
  fermentationHint: "Fermentation steps are saved with the recipe. They don't change the numbers.",
  fermentationNameError: `Give the step a name, 1 to ${FERMENTATION_NAME_MAX} characters.`,
  tasteTitle: "Taste",
  tasteHint: "Rate each from 1 to 5. The Serving display shows these next to the beer's numbers. They don't change the numbers.",
  tasteUnset: "Not set",
  fermentationFirst: "This is the first step",
  fermentationFinal: "This is the last step",
  more: "More",
  moreName: (name: string) => `More actions for ${name}`,
  miscTitle: "Misc",
  miscAdd: "Add misc",
  miscEmpty: "No additions yet.",
  miscMax: `A recipe can have at most ${MISC_MAX_LINES} misc additions`,
  miscHint: "Misc additions are saved with the recipe. They don't change the numbers. They appear on the brew-day steps and the shopping list.",
  miscNameError: `Give the addition a name, up to ${MISC_NAME_MAX} characters.`,
  miscNotesError: `Notes can be up to ${MISC_NOTES_MAX} characters.`,
  needMore: "Add a fermentable and a yeast to see the numbers.",
  unverifiedHelp: "Lines marked unverified use typical catalogue values. Check them against your pack.",
  waterNoAdditions: "No water additions.",
  waterCalculateHelp: "Fills in salt grams for the target. Salts only raise ions, so a value already above the target stays there.",
  typicalStyles: "Typical styles (approximate ranges)",
  styleFailed: "Couldn't add that style. Check your connection and try again.",
  waterNoProfiles: "No water profiles yet. Add the numbers from your water report on the",
  waterNoProfilesLink: "water page",
  waterManage: "Manage water profiles",
  waterNoSource: "Choose a source water to see the ions.",
  waterNeedMore: "Add equipment, a fermentable and a yeast to see the ions.",
  waterPresetNote: "Typical values, not yet checked against a cited source.",
  waterUnverified: "Residual alkalinity with slaked lime isn't verified against a reference tool yet.",
  recipesLink: "Recipes",
  edit: "Edit",
  doneEditing: "Done editing",
  readingEmpty: "No ingredients yet. Choose Edit to add them.",
  aboveStyle: "Above style range",
  belowStyle: "Below style range",
  brewThis: "Brew this",
  brewStarting: "Starting…",
  brewNeedsNumbers: "Add equipment, a fermentable and a yeast to brew this.",
  brewUnsaved: (why: string) => `This recipe couldn't be saved, so no batch was started: ${why}.`,
  brewSignIn: "sign in to sync it",
  brewUnreached: "the server couldn't be reached",
  brewFailed: "Couldn't start a batch. Give it another go.",
  batchesTitle: "Batches",
  noBatches: "No batches yet.",
  batchesFailed: "Couldn't load your batches. Reload the page to try again.",
  deleteRecipe: "Delete recipe",
  deleteReadOnly: "Edit this recipe in this tab to delete it.",
  deleteTitle: (name: string) => `Delete “${name}”?`,
  deleteBatches: "Its batches (brewing records, including readings and notes) are removed too. This cannot be undone.",
  deleteCounting: "Counting its batches…",
  deleteCount: (count: number) => `This recipe has ${count === 0 ? "no batches" : count === 1 ? "1 batch" : `${count} batches`}.`,
  deleteCountFailed: "Couldn't count this recipe's batches. Check your connection and that you're signed in.",
  deleteFailed: "Couldn't delete this recipe. Check your connection and that you're signed in.",
  deleteCancel: "Cancel",
  deleteConfirm: "Delete",
  deleteRetry: "Retry",
  deleting: "Deleting…",
  substitute: "Substitute",
  substitutePreviewTitle: "Before and after",
  substituteNoStyle: "No style selected, so there is no style fit.",
  substituteWithinStyle: "Within style range",
  substituteNoNumbers: "The numbers can't be computed for this recipe, so there is nothing to compare.",
  substituteAcceptBlocked: "Accept is unavailable until the numbers can be computed.",
  keepIbuDry: "Dry hops add no bitterness, so there is no IBU to keep.",
  batchScaleQuestion: "Scale ingredients to the new size?",
  batchScale: "Scale ingredients",
  batchKeep: "Keep as is",
  batchKeptNote: "Batch size changed. The ingredients are the same, so the beer is different.",
  packFit: "Fit to packs",
  fitTarget: "Fit to target",
  fitTargetKind: "Target",
  fitTargetValue: "Target value",
  fitTargetApply: "Apply",
  fitTargetNoChange: "Nothing to change: the recipe already fits.",
  packFitSize: "Pack size",
  packFitAmountNow: "Amount now",
  packFitIbuNow: "IBU now",
  packFitOptions: "Fitted amount",
  packFitDry: "Dry-hop rounding changes no IBU",
  packFitPickFirst: "Pick an amount first",
  keepIbuImpossible: "Keep IBU isn't possible here: the replacement would add no bitterness or need an amount over the limit.",
  conflictNotice: "This recipe was also changed on another device. Your version is kept and the other version is saved on the server. Restore other version replaces the version on this page; the replaced version is saved on the server first, though the app can't show it yet.",
  conflictCompare: "Compare",
  conflictRestore: "Restore other version",
  conflictRestoring: "Restoring the other version…",
  conflictDismiss: "Dismiss",
  conflictClose: "Close comparison",
  conflictTitle: "Your version and the other version",
  conflictYours: "Your version",
  conflictOther: "The other version",
  conflictNone: "No differences",
  conflictChanged: "Changed",
  conflictOnlyYours: "Only in your version",
  conflictOnlyOther: "Only in the other version",
  conflictAbsent: "Not in this version",
  conflictNotCompared: "Taste, notes and clone details aren't compared here. Restore other version replaces them too.",
  conflictRestored: "Restored the other version. Your previous version is saved on the server, though the app can't show it yet. You can put it back here until you edit again or leave this page.",
  conflictKeepFailed: "Couldn't save your version on the server, so nothing was restored. Check your connection and try again.",
  conflictPutBack: "Put back my version",
  historyUndo: "Undo",
  historyRedo: "Redo",
  historyTitle: "History",
  historyHint: "Undo, Redo and a step in this list each apply as a new change that is saved like any other. The list starts over when you reload or another tab takes over.",
  historyReadOnly: "Edit this recipe in this tab to undo or redo.",
  historyNothing: "Nothing to undo or redo yet.",
  historyNoUndo: "Nothing to undo.",
  historyNoRedo: "Nothing to redo.",
  nameError: "Give the recipe a name, up to 100 characters.",
  dryHopTotal: "Dry hop",
  dryHopTypical: "Typical for",
  dryHopFamily: {
    "hazy-ipa": "a hazy IPA",
    "pale-ipa": "a pale ale",
    dark: "a dark beer",
    lager: "a lager",
    wheat: "a wheat beer",
    hoppy: "a hoppy beer",
  },
} as const;

const REASONS: Record<string, string> = {
  invalid_body: "the recipe has a value the server can't accept",
  unknown_reference: "its style or equipment is gone",
  unknown_table: "the server doesn't know this kind of document",
  not_found: "the server doesn't have this recipe",
  id_taken: "this recipe id belongs to another account",
};

export function reasonText(reason: string | null): string {
  return reason ? (REASONS[reason] ?? reason) : "something went wrong";
}

export type StatusView = { text: string; signIn: boolean };

export function statusView(status: DocStatus): StatusView {
  switch (status.status) {
    case "synced":
      return { text: TEXT.saved, signIn: false };
    case "pending":
    case "no-local-store":
      return { text: TEXT.saving, signIn: false };
    case "local-only":
      return { text: TEXT.localOnly, signIn: false };
    case "auth-required":
      return { text: TEXT.authRequired, signIn: true };
    case "rejected":
      return { text: `Couldn't save to the server: ${reasonText(status.reason)}. Your changes are kept here`, signIn: false };
  }
}

export function withUnit(value: number | string, unit: string): string {
  return `${value}${NBSP}${unit}`;
}

export function moveLabel(name: string, direction: "up" | "down"): string {
  return `Move ${name} ${direction}`;
}
