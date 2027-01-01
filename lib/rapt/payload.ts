export type RaptReading = { gravity: number | null; temperature: number | null; device: string | null };

export const MAX_BODY = 2048;

function numberFrom(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(number) ? number : null;
}

export function parsePayload(text: string): RaptReading | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const { gravity, temperature, device } = data as Record<string, unknown>;
  const sent = numberFrom(gravity);
  return {
    // RAPT's docs don't say whether @gravity is 1.048 or 1048.
    gravity: sent !== null && sent > 500 ? sent / 1000 : sent,
    temperature: numberFrom(temperature),
    device: typeof device === "string" ? device.slice(0, 100) : null,
  };
}
