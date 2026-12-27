import { cookies } from "next/headers";
import { parseUi, UI_COOKIE } from "../lib/ui-version";

export async function isV2() {
  return parseUi((await cookies()).get(UI_COOKIE)?.value) === "2";
}
