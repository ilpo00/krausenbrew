export const DISPLAY_NAME_MAX = 40;

export function displayName(metadata: Record<string, unknown> | undefined): string {
  const value = metadata?.display_name;
  return typeof value === "string" ? Array.from(value.trim()).slice(0, DISPLAY_NAME_MAX).join("") : "";
}
