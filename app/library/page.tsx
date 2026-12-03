import { redirect } from "next/navigation";
import { listOwn } from "../../lib/library/repository";
import { createClient } from "../../lib/supabase/server";
import { LibraryView } from "./library-view";

export default async function LibraryPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const own = await listOwn(supabase);

  return (
    <LibraryView
      initialIngredients={own?.ingredients ?? []}
      initialStyles={own?.styles ?? []}
      loadFailed={own === null}
    />
  );
}
