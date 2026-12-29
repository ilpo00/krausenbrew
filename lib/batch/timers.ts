import type { BatchBody } from "./body";
import { brewedHops } from "./changes";

export const BOIL_STEP_ID = "boil";
export const STALE_AFTER_MS = 12 * 60 * 60 * 1000;

export function startTimer(body: BatchBody, stepId: string, minutes: number, now: number): BatchBody {
  return { ...body, timers: { ...body.timers, [stepId]: now + minutes * 60_000 } };
}

export function stopTimer(body: BatchBody, stepId: string): BatchBody {
  const timers = { ...body.timers };
  delete timers[stepId];
  const rest = { ...body };
  delete rest.timers;
  return Object.keys(timers).length === 0 ? rest : { ...rest, timers };
}

export function remainingMs(body: BatchBody, stepId: string, now: number): number | null {
  const end = body.timers?.[stepId];
  if (end === undefined || now - end > STALE_AFTER_MS) return null;
  return Math.max(0, end - now);
}

export function clock(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  const two = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
}

export function boilMinutesLeft(body: BatchBody, now: number): number | null {
  const ms = remainingMs(body, BOIL_STEP_ID, now);
  return ms === null ? null : Math.floor(ms / 60_000);
}

export type Addition = { stepId: string; inMs: number };

export function nextBoilAddition(body: BatchBody, now: number): Addition | null {
  const left = remainingMs(body, BOIL_STEP_ID, now);
  if (left === null) return null;
  const ticked = new Set(body.ticked ?? []);
  const additions = [
    ...brewedHops(body)
      .filter((line) => line.use === "boil" && line.massG > 0)
      .map((line) => ({ stepId: `hop-${line.id}`, timeMin: line.timeMin })),
    ...(body.recipe_snapshot.recipe.misc ?? []).flatMap((line) =>
      line.stage === "boil" && line.timeMin !== null ? [{ stepId: `misc-${line.id}`, timeMin: line.timeMin }] : [],
    ),
  ]
    .filter((item) => !ticked.has(item.stepId))
    .sort((a, b) => b.timeMin - a.timeMin);
  const [next] = additions;
  return next ? { stepId: next.stepId, inMs: Math.max(0, left - next.timeMin * 60_000) } : null;
}
