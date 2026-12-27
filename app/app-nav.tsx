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
  return (await getUser()) ? <NavLinks /> : <PublicNav />;
}

export async function AppFooter() {
  return (await getUser()) ? null : <PublicFooter ui={parseUi((await cookies()).get(UI_COOKIE)?.value)} />;
}
