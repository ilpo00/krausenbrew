import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { listTaps } from "../../lib/tap/repository";
import { ServingScreen } from "./serving-screen";

export default async function ServingPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  return <ServingScreen initial={await listTaps(supabase)} />;
}
