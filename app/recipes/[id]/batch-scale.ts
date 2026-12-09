import type { RecipeBody } from "../../../lib/recipe/body";
import { scaleBodyToBatch } from "../../../lib/recipe/scale";
import type { EditMode } from "./recipe-view";

export const BATCH_INPUT_ID = "recipe-batch";

type Edit = (update: (body: RecipeBody) => RecipeBody, mode: EditMode) => void;

export type BatchScaleState = {
  pending: { base: number; size: number; snapshot: RecipeBody } | null;
  note: boolean;
};

export const IDLE: BatchScaleState = { pending: null, note: false };

const withoutBatch = (body: RecipeBody) => JSON.stringify({ ...body, batchSizeL: 0 });

export function isQuestionOpen(state: BatchScaleState, body: RecipeBody): boolean {
  return state.pending !== null && withoutBatch(body) === withoutBatch(state.pending.snapshot);
}

export function isNoteShown(state: BatchScaleState, body: RecipeBody): boolean {
  return state.note || (state.pending !== null && !isQuestionOpen(state, body));
}

export function commitBatchSize(state: BatchScaleState, base: number, size: number, body: RecipeBody, edit: Edit): BatchScaleState {
  if (size === base) {
    edit((current) => ({ ...current, batchSizeL: size }), "now");
    return state;
  }
  return { pending: { base, size, snapshot: body }, note: false };
}

export function scaleIngredients(state: BatchScaleState, edit: Edit, focus: () => void): BatchScaleState {
  const pending = state.pending;
  if (!pending) return state;
  edit((current) => scaleBodyToBatch({ ...current, batchSizeL: pending.base }, pending.size), "now");
  focus();
  return IDLE;
}

export function keepAsIs(state: BatchScaleState, edit: Edit, focus: () => void): BatchScaleState {
  const pending = state.pending;
  if (!pending) return state;
  edit((current) => ({ ...current, batchSizeL: pending.size }), "now");
  focus();
  return { pending: null, note: true };
}

export const focusBatchInput = () => document.getElementById(BATCH_INPUT_ID)?.focus();
