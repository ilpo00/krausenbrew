import { redirect } from "next/navigation";
import { selectFromEnv } from "../../../lib/recipe-gen/provider";
import { createClient } from "../../../lib/supabase/server";
import { isV2 } from "../../ui-v2";
import v2Page from "../../v2-page.module.css";
import recipes from "../recipes.module.css";
import { RecipeCreator } from "./recipe-creator";
import v2Styles from "./recipe-creator-v2.module.css";

export default async function CreateRecipePage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const switchedOn = selectFromEnv(process.env).status === "ready";

  const creator = <RecipeCreator userId={user.id} switchedOn={switchedOn} />;

  if (!(await isV2())) {
    return (
      <main className={recipes.page}>
        <header className={recipes.header}>
          <h1 className={recipes.title}>Create with a prompt</h1>
        </header>
        {creator}
      </main>
    );
  }
  return (
    <main>
      <div className={`${v2Page.page} ${v2Styles.page}`}>
        <h1>Create with a prompt</h1>
        {creator}
      </div>
    </main>
  );
}
