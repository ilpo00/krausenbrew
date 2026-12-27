import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { listOwn } from "../../lib/library/repository";
import { computeNumbers } from "../../lib/recipe/calc";
import { listEquipment, listRecipes } from "../../lib/recipe/repository";
import { createClient } from "../../lib/supabase/server";
import { parseUi, UI_COOKIE } from "../../lib/ui-version";
import { beerGround } from "../beer-ground";
import v2Page from "../v2-page.module.css";
import { NewRecipeButton } from "./new-recipe-button";
import { RecipesHeading } from "./recipes-heading";
import listV2 from "./recipe-list-v2.module.css";
import styles from "./recipes.module.css";

const formatUpdated = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export default async function RecipesPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const v2 = parseUi((await cookies()).get(UI_COOKIE)?.value) === "2";
  const recipes = await listRecipes(supabase, await listOwn(supabase));
  const equipment = v2 ? await listEquipment(supabase) : null;

  return (
    <main className={v2 ? `${v2Page.page} ${listV2.page}` : styles.page}>
      <header className={styles.header}>
        <RecipesHeading />
        <div className={styles.actions}>
          <NewRecipeButton userId={user.id} />
          <Link href="/recipes/create" className={`${styles.signOut} ${styles.linkButton}`}>
            Create with a prompt
          </Link>
        </div>
      </header>
      {recipes === null ? (
        <p role="alert" className={styles.empty}>
          Couldn&apos;t load your recipes. Reload the page to try again.
        </p>
      ) : recipes.length === 0 ? (
        <p className={styles.empty}>No recipes yet. Start one, or type in one you found.</p>
      ) : v2 ? (
        <ul className={listV2.list}>
          {recipes.map((recipe) => {
            const { body } = recipe;
            const profile = equipment?.find((option) => option.id === body?.equipmentProfileId);
            const numbers = body && computeNumbers(body, profile?.body ?? null);
            return (
              <li key={recipe.id} className={listV2.row} {...beerGround(numbers?.ebc ?? null)}>
                <Link href={`/recipes/${recipe.id}`} className={listV2.name}>
                  {recipe.name}
                </Link>
                <span>{recipe.styleName ?? "No style"}</span>
                <time dateTime={recipe.updatedAt}>
                  Updated {formatUpdated.format(new Date(recipe.updatedAt))}&nbsp;UTC
                </time>
              </li>
            );
          })}
        </ul>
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
