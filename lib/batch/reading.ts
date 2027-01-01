import { parseNumber } from "../library/body";

export const TABLE = "reading";
export const ROLES = ["og", "fg"] as const;
export type ReadingRole = (typeof ROLES)[number];

export const GRAVITY_MIN = 0.99;
export const GRAVITY_MAX = 1.2;

export type Reading = { id: string; measuredAt: string; gravitySg: number | null; role: ReadingRole | null; temperatureC?: number };

export type Parsed = { ok: true; value: number } | { ok: false };

export function parseGravity(text: string): Parsed {
  const value = parseNumber(text);
  return value !== null && value >= GRAVITY_MIN && value <= GRAVITY_MAX ? { ok: true, value } : { ok: false };
}

export function manualReadingRow(input: { batchId: string; role: ReadingRole; gravitySg: number; measuredAt: string }) {
  return {
    batch_id: input.batchId,
    measured_at: input.measuredAt,
    gravity_sg: input.gravitySg,
    role: input.role,
    source: "manual",
  };
}

export function toReading(row: Record<string, unknown>, id: string): Reading | null {
  if (typeof row.measured_at !== "string" || Number.isNaN(Date.parse(row.measured_at))) return null;
  const gravity = typeof row.gravity_sg === "number" ? row.gravity_sg : null;
  const role = ROLES.find((candidate) => candidate === row.role) ?? null;
  const temperature = typeof row.temperature_c === "number" ? { temperatureC: row.temperature_c } : {};
  return { id, measuredAt: row.measured_at, gravitySg: gravity, role, ...temperature };
}

export function latestByRole(readings: readonly Reading[]): Record<ReadingRole, Reading | null> {
  const latest = { og: null, fg: null } as Record<ReadingRole, Reading | null>;
  for (const reading of readings) {
    if (!reading.role || reading.gravitySg === null) continue;
    const current = latest[reading.role];
    if (!current || Date.parse(reading.measuredAt) >= Date.parse(current.measuredAt)) latest[reading.role] = reading;
  }
  return latest;
}

export function measuredGravities(readings: readonly Reading[]): { og: number; fg: number } | null {
  const latest = latestByRole(readings);
  const og = latest.og?.gravitySg ?? null;
  const fg = latest.fg?.gravitySg ?? null;
  return og !== null && fg !== null && fg <= og ? { og, fg } : null;
}
