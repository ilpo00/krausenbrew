import Link from "next/link";
import { redirect } from "next/navigation";
import { listOwn } from "../../lib/library/repository";
import { listRecipes } from "../../lib/recipe/repository";
import { createClient } from "../../lib/supabase/server";
import { NewRecipeButton } from "./new-recipe-button";
import { RecipesHeading } from "./recipes-heading";
import { SignOutButton } from "./sign-out-button";
import styles from "./recipes.module.css";

const formatUpdated = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export default async function RecipesPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const recipes = await listRecipes(supabase, await listOwn(supabase));

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <RecipesHeading />
        <div className={styles.actions}>
          <NewRecipeButton userId={user.id} />
          <Link href="/recipes/create" className={`${styles.signOut} ${styles.linkButton}`}>
            Create with a prompt
          </Link>
          <SignOutButton />
        </div>
      </header>
      {recipes === null ? (
        <p role="alert" className={styles.empty}>
          Couldn&apos;t load your recipes. Reload the page to try again.
        </p>
      ) : recipes.length === 0 ? (
        <p className={styles.empty}>No recipes yet. Start one, or type in one you found.</p>
      ) : (
        <ul className={styles.list}>
          {recipes.map((recipe) => (
            <li key={recipe.id} className={styles.item}>
              <Link href={`/recipes/${recipe.id}`} className={styles.itemLink}>
                {recipe.name}
              </Link>
              <span className={styles.meta}>{recipe.styleName ?? "No style"}</span>
              <time dateTime={recipe.updatedAt} className={styles.meta}>
                Updated {formatUpdated.format(new Date(recipe.updatedAt))}&nbsp;UTC
              </time>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
