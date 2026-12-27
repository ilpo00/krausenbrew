export const UI_COOKIE = "ui";

export type UiVersion = "1" | "2";

export const DEFAULT_UI: UiVersion = "1";

export function parseUi(value: string | undefined): UiVersion {
  return value === "1" || value === "2" ? value : DEFAULT_UI;
}
