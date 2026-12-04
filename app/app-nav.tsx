import { createClient } from "../lib/supabase/server";
import { NavLinks } from "./nav-links";

export async function AppNav() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  return user ? <NavLinks /> : null;
}
