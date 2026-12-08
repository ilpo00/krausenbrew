import { cache } from "react";
import { createClient } from "../lib/supabase/server";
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
  return (await getUser()) ? null : <PublicFooter />;
}
