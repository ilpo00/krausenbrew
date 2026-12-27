import { cookies } from "next/headers";
import { cache } from "react";
import { createClient } from "../lib/supabase/server";
import { parseUi, UI_COOKIE } from "../lib/ui-version";
import { NavLinks } from "./nav-links";
import { PublicFooter } from "./public-footer";
import { PublicNav } from "./public-nav";

export const getUser = cache(async () => {
  const supabase = await createClient();
  return supabase ? (await supabase.auth.getUser()).data.user : null;
});

export async function AppNav() {
  const v2 = parseUi((await cookies()).get(UI_COOKIE)?.value) === "2";
  return (await getUser()) ? <NavLinks v2={v2} /> : <PublicNav v2={v2} />;
}

export async function AppFooter() {
  return (await getUser()) ? null : <PublicFooter ui={parseUi((await cookies()).get(UI_COOKIE)?.value)} />;
}
