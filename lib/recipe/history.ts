import type { RecipeBody } from "./body";
import { SECTIONS, compareBodies, normalise, type Names } from "./compare";

export const MAX_STEPS = 20;

export type Step = { id: number; before: RecipeBody; after: RecipeBody };

export type History = {
  steps: Step[];
  line: RecipeBody[];
  cursor: number;
  nextId: number;
};

export type Move = { target: RecipeBody; history: History };

export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = Object.keys(left).filter((key) => left[key] !== undefined);
  const others = Object.keys(right).filter((key) => right[key] !== undefined);
  return keys.length === others.length && keys.every((key) => same(left[key], right[key]));
}

export function createHistory(body: RecipeBody | null): History {
  return { steps: [], line: body ? [normalise(body)] : [], cursor: body ? 0 : -1, nextId: 1 };
}

export const clear = (): History => createHistory(null);

export const canUndo = (history: History): boolean => history.cursor > 0;
export const canRedo = (history: History): boolean => history.cursor >= 0 && history.cursor < history.line.length - 1;

function push(history: History, line: RecipeBody[], cursor: number, before: RecipeBody, after: RecipeBody): History {
  const steps = [...history.steps, { id: history.nextId, before, after }];
  const overflow = Math.max(0, line.length - (MAX_STEPS + 1));
  return {
    steps: steps.slice(-MAX_STEPS),
    line: line.slice(overflow),
    cursor: cursor - overflow,
    nextId: history.nextId + 1,
  };
}

function append(history: History, after: RecipeBody): History {
  const current = history.line[history.cursor];
  const line = [...history.line.slice(0, history.cursor + 1), after];
  return push(history, line, line.length - 1, current, after);
}

export function record(history: History, body: RecipeBody): History {
  if (history.cursor < 0) return history;
  const after = normalise(body);
  return same(history.line[history.cursor], after) ? history : append(history, after);
}

function moveTo(history: History, index: number): Move {
  const target = history.line[index];
  return { target, history: push(history, history.line, index, history.line[history.cursor], target) };
}

export function undo(history: History): Move | null {
  return canUndo(history) ? moveTo(history, history.cursor - 1) : null;
}

export function redo(history: History): Move | null {
  return canRedo(history) ? moveTo(history, history.cursor + 1) : null;
}

export function jump(history: History, stepId: number): Move | null {
  const step = history.steps.find((item) => item.id === stepId);
  if (!step || history.cursor < 0 || same(history.line[history.cursor], step.after)) return null;
  const indexes = history.line.map((body, index) => (same(body, step.after) ? index : -1)).filter((index) => index >= 0);
  if (indexes.length === 0) return { target: step.after, history: append(history, step.after) };
  const nearest = indexes.reduce((best, index) => (Math.abs(index - history.cursor) < Math.abs(best - history.cursor) ? index : best));
  return moveTo(history, nearest);
}

export function stepLabel(step: Step, names: Names): string {
  const comparison = compareBodies(step.after, step.before, names);
  const labels: string[] = comparison.settings.map((setting) => `${setting.field}: ${setting.other} to ${setting.yours}`);
  for (const change of comparison.water) labels.push(`Water: ${change.field}: ${change.other} to ${change.yours}`);
  for (const { kind, label } of SECTIONS) {
    for (const line of comparison.lines[kind]) {
      if (line.kind === "only-yours") labels.push(`${label} added: ${line.label}`);
      else if (line.kind === "only-other") labels.push(`${label} removed: ${line.label}`);
      else {
        for (const change of line.changes) labels.push(`${label}: ${line.label}: ${change.field} ${change.other} to ${change.yours}`);
      }
    }
  }
  if (labels.length === 0) return "Other details changed";
  return labels.length === 1 ? labels[0] : `${labels[0]} and ${labels.length - 1} more`;
}
