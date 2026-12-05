const pad = (value: number, length = 2) => String(value).padStart(length, "0");

export function localDate(date: Date): string {
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function localDateTime(date: Date): string {
  return `${localDate(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export type TimeField = { value: string; changed: boolean };

export function currentTimeField(now: Date): TimeField {
  return { value: localDateTime(now), changed: false };
}

export function measuredAtIso(field: TimeField, now: Date): string | null {
  if (!field.changed) return now.toISOString();
  const entered = new Date(field.value);
  return Number.isNaN(entered.getTime()) ? null : entered.toISOString();
}

export function openPicker(event: { currentTarget: { showPicker?: () => void } }): void {
  try {
    event.currentTarget.showPicker?.();
  } catch {
    return;
  }
}
