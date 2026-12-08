import { redirect } from "next/navigation";
import { selectFromEnv } from "../../../lib/recipe-gen/provider";
import { createClient } from "../../../lib/supabase/server";
import recipes from "../recipes.module.css";
import { RecipeCreator } from "./recipe-creator";

export default async function CreateRecipePage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const switchedOn = selectFromEnv(process.env).status === "ready";

  return (
    <main className={recipes.page}>
      <header className={recipes.header}>
        <h1 className={recipes.title}>Create with a prompt</h1>
      </header>
      <RecipeCreator userId={user.id} switchedOn={switchedOn} />
    </main>
  );
}
