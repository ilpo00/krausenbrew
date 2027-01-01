import { NBSP } from "../../../lib/recipe/fields";
import type { DocStatus } from "../../../lib/outbox/types";
import type { StatusView } from "../../recipes/[id]/messages";
import { TEXT as RECIPE_TEXT } from "../../recipes/[id]/messages";

export const TEXT = {
  opening: "Opening your batch…",
  notFound: "We couldn't find this batch.",
  loadFailed: "Couldn't load this batch. Reload the page to try again.",
  notConnected: "This app isn't connected to its database, so batches can't open here.",
  brewDayLink: "Brew day checklist",
  shoppingListLink: "Shopping list",
  recipeLink: "Open the recipe",
  recipeDeleted: "This recipe was deleted. The batch keeps its own copy of it.",
  linksTitle: "Links",
  numbersRow: "Numbers",
  statusTitle: "Status",
  statusLabel: "Change status",
  finish: "Mark as finished",
  reopen: "Reopen",
  archive: "Archive",
  restore: "Restore",
  archivedNote: "This batch is archived. It is hidden from your lists. This page, its brew day and its shopping list still open from a link.",
  statusSet: (label: string) => `Status set to ${label}.`,
  finished: "Marked as finished.",
  reopened: "Reopened.",
  archived: "Archived. Hidden from your lists.",
  restored: "Restored to your lists.",
  tapTitle: "Tap",
  tapChoice: "Choose a tap",
  tapSlot: (slot: number) => `Tap ${slot}`,
  tapPut: "Put on tap",
  tapTakeOff: (slot: number) => `Take off tap ${slot}`,
  tapOn: (slot: number) => `This beer is on tap ${slot}.`,
  tapNotOn: "This beer isn't on a tap. A tap shows on the Serving display.",
  tapPutDone: (slot: number) => `Put on tap ${slot}.`,
  tapTakenOff: (slot: number) => `Taken off tap ${slot}.`,
  tapFailed: "Couldn't change the tap. Give it another go.",
  brewDate: "Brew date",
  notes: "Notes",
  numbersTitle: "Calculated and measured",
  numbersNote: "Calculated numbers were frozen when you started this batch. Editing the recipe later doesn't change them.",
  changesTitle: "Changed on brew day",
  changed: (planned: string, brewed: string) => `Planned ${planned}. Brewed ${brewed}.`,
  added: (brewed: string) => `Added ${brewed}.`,
  changedBitterness: (now: string, planned: string) => `Bitterness as brewed ${now} IBU, planned ${planned} IBU`,
  fermentationTitle: "Fermentation",
  fermentationNote: "Frozen when you started this batch.",
  noFermentation: "No fermentation steps in this recipe.",
  chartGravity: "Gravity",
  chartTemperature: "Temperature",
  readingsTitle: "Readings",
  noReadings: "No readings yet. Add the gravity you measured.",
  addTitle: "Add a reading",
  kind: "Reading of",
  gravity: "Gravity",
  measuredAt: "Measured at",
  add: "Add reading",
  adding: "Adding…",
  gravityError: `Enter a gravity from 0.990 to 1.200${NBSP}SG.`,
  timeError: "Enter the date and time you measured it.",
  addFailed: "Couldn't add this reading. Give it another go.",
  fgAboveOg: "Final gravity is higher than original gravity. Check the readings and add a corrected one.",
  latestNote: "The latest reading of each kind shows here. To correct a mistake, add a new reading.",
  notMeasured: "Not measured yet",
  notMeasuredHere: "Not measured",
  dismiss: "Dismiss",
  localOnly: "Saved on this computer. Will sync when online",
  saving: "Saving…",
  readingRejected: "A reading wasn't saved to the server. See Readings below.",
  rowRejected: "The server didn't accept this reading. Dismiss it and add it again.",
  fgLabel: RECIPE_TEXT.fgLabel,
  fgNote: RECIPE_TEXT.fgNote,
} as const;

const REASONS: Record<string, string> = {
  invalid_body: "the batch has a value the server can't accept",
  unknown_reference: "its recipe isn't on the server",
  unknown_table: "the server doesn't know this kind of document",
  not_found: "the server doesn't have this batch",
  id_taken: "this batch id belongs to another account",
};

export function reasonText(reason: string | null): string {
  return reason ? (REASONS[reason] ?? reason) : "something went wrong";
}

export function statusView(status: DocStatus): StatusView {
  switch (status.status) {
    case "synced":
      return { text: RECIPE_TEXT.saved, signIn: false };
    case "pending":
    case "no-local-store":
      return { text: TEXT.saving, signIn: false };
    case "local-only":
      return { text: RECIPE_TEXT.localOnly, signIn: false };
    case "auth-required":
      return { text: RECIPE_TEXT.authRequired, signIn: true };
    case "rejected":
      return { text: `Couldn't save to the server: ${reasonText(status.reason)}. Your changes are kept here`, signIn: false };
  }
}

export function rowNote(status: DocStatus): string | null {
  switch (status.status) {
    case "synced":
      return null;
    case "pending":
    case "no-local-store":
      return TEXT.saving;
    case "local-only":
      return TEXT.localOnly;
    case "auth-required":
      return RECIPE_TEXT.authRequired;
    case "rejected":
      return TEXT.rowRejected;
  }
}
