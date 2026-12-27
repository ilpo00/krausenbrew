import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { listBatchesForRecipe } from "../../../lib/batch/repository";
import { listOwn } from "../../../lib/library/repository";
import { conflictFromRevision } from "../../../lib/recipe/compare";
import { listEquipmentOrCreate, loadConflictRevision, loadRecipe } from "../../../lib/recipe/repository";
import { listWaterProfiles } from "../../../lib/water/repository";
import { createClient } from "../../../lib/supabase/server";
import { parseUi, UI_COOKIE } from "../../../lib/ui-version";
import { TEXT } from "./messages";
import { RecipeEditor } from "./recipe-editor";
import styles from "./recipe-editor.module.css";

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const ui = parseUi((await cookies()).get(UI_COOKIE)?.value);
  const [recipe, equipment, library, waterProfiles, batches, revision] = await Promise.all([
    loadRecipe(supabase, id),
    listEquipmentOrCreate(supabase),
    listOwn(supabase),
    listWaterProfiles(supabase),
    listBatchesForRecipe(supabase, id),
    loadConflictRevision(supabase, id),
  ]);

  return (
    <main className={styles.page}>
      {recipe.status === "failed" || !equipment || !library || !waterProfiles ? (
        <p role="alert" className={styles.notice}>
          {TEXT.loadFailed}
        </p>
      ) : (
        <RecipeEditor
          ui={ui}
          userId={user.id}
          recipeId={id}
          server={recipe.status === "found" ? { version: recipe.version, body: recipe.body } : null}
          styleOptions={library.styles.map((style) => ({ id: style.id, name: style.name, body: style.body }))}
          equipment={equipment}
          waterProfiles={waterProfiles}
          ingredients={library.ingredients}
          batches={batches}
          conflict={recipe.status === "found" ? conflictFromRevision(recipe.version, revision) : null}
        />
      )}
    </main>
  );
}
