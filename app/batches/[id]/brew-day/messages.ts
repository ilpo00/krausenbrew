import type { DocStatus } from "../../../../lib/outbox/types";

export const TEXT = {
  title: "Brew day checklist",
  opening: "Opening your batch…",
  notFound: "We couldn't find this batch.",
  loadFailed: "Couldn't load this batch. Reload the page to try again.",
  notConnected: "This app isn't connected to its database, so batches can't open here.",
  backToBatch: "Back to the batch",
  shoppingList: "Shopping list",
  backToBatches: "Go to your recipes",
  stepsLabel: "Steps",
  progress: (done: number, total: number) => `${done} of ${total} steps done`,
  frozenNote: "Amounts come from the numbers frozen when you started this batch, plus any hop changes you save here.",
  readings: "Go to readings",
  saved: "Saved",
  saving: "Saving…",
  localOnly: "Saved on this computer. Will sync when online",
  authRequired: "Saved on this computer.",
  signIn: "Sign in to sync",
  noLocalStore: "This browser can't save your ticks. They are only safe once they show Saved",
  leave: "Leave",
  position: (index: number, total: number) => `${index} of ${total}`,
  positionLabel: (index: number, total: number) => `Step ${index} of ${total}, all steps`,
  allSteps: "All steps",
  stepDone: "Done",
  stepCurrent: "You are here",
  showHow: "Show me how",
  done: "Done",
  notDone: "Mark as not done",
  undo: "Undo",
  allDone: "All steps are done",
  hopChange: "Change this hop",
  hopAdd: "Add a hop",
  hopName: "Hop",
  hopGrams: "Grams",
  hopAlpha: "Alpha acid, %",
  hopMinutes: "Minutes",
  hopSave: "Save change",
  hopAddSave: "Add to the brew",
  hopReset: "Back to the plan",
  hopWorkOut: "Work out the grams",
  hopInvalid: "Check the grams, alpha acid and minutes.",
  hopNoGrams: "No amount of this hop at this time gets you to the planned bitterness.",
  bitternessLabel: "Bitterness after your changes",
  bitterness: (now: string, planned: string) => `Bitterness now ${now} IBU, planned ${planned} IBU`,
  minutesLeft: "Minutes of boil left",
  suggestGrams: (name: string, timeMin: number, from: string, to: string) => `${name} at ${timeMin}\u00a0min: use ${to} instead of ${from}`,
  suggestMinutes: (name: string, from: number, to: number) => `${name}: add at ${to}\u00a0min instead of ${from}\u00a0min`,
  useThis: "Use this",
  timerStart: (minutes: number) => `Start ${minutes}\u00a0min timer`,
  timerStop: "Stop timer",
  timerUp: "Time is up",
  timersLabel: "Running timers",
  timerNote: "The timer keeps time if you leave this page, but only sounds while it is open.",
  nextAddition: (title: string, inTime: string) => `Next, in ${inTime}: ${title}`,
  dueAddition: (title: string) => `Now: ${title}`,
  grainTemperature: "Grain temperature, °C",
  grainTemperatureError: (min: number, max: number) => `Enter a number from ${min} to ${max}.`,
} as const;

export type StatusView = { text: string; signIn: boolean };

const REASONS: Record<string, string> = {
  invalid_body: "the batch has a value the server can't accept",
  unknown_reference: "its recipe isn't on the server",
  unknown_table: "the server doesn't know this kind of document",
  not_found: "the server doesn't have this batch",
  id_taken: "this batch id belongs to another account",
};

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
    case "rejected": {
      const reason = status.reason ? (REASONS[status.reason] ?? status.reason) : "something went wrong";
      return { text: `Couldn't save to the server: ${reason}. Your ticks are kept here`, signIn: false };
    }
  }
}
