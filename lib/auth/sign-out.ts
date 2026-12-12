import type { SupabaseClient } from "@supabase/supabase-js";

export async function signOut(
  supabase: SupabaseClient | null,
  scope: "local" | "global",
  onSignedOut: () => void,
): Promise<boolean> {
  const result = await supabase?.auth.signOut({ scope });
  if (result?.error) return false;
  onSignedOut();
  return true;
}
