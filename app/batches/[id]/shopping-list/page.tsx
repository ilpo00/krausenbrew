import { brewedRecipe } from "../../../../lib/batch/changes";
import Link from "next/link";
import { redirect } from "next/navigation";
import { buildShoppingList } from "../../../../lib/batch/shopping-list";
import { loadBatch } from "../../../../lib/batch/repository";
import { createClient } from "../../../../lib/supabase/server";
import { isV2 } from "../../../ui-v2";
import v2Page from "../../../v2-page.module.css";
import { ShoppingListView } from "./list";
import { ShoppingListViewV2 } from "./list-v2";
import { TEXT } from "./messages";
import styles from "./shopping-list.module.css";
import v2Styles from "./shopping-list-v2.module.css";

export default async function ShoppingListPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const batch = await loadBatch(supabase, id);

  const v2 = await isV2();
  const View = v2 ? ShoppingListViewV2 : ShoppingListView;
  const content =
    batch.status === "found" ? (
      <View name={batch.body.recipe_snapshot.recipe.name} batchId={id} list={buildShoppingList(brewedRecipe(batch.body))} />
    ) : (
      <>
        <h1 className={styles.title}>{TEXT.title}</h1>
        <p role={batch.status === "failed" ? "alert" : undefined} className={styles.notice}>
          {batch.status === "failed" ? TEXT.loadFailed : TEXT.notFound}
        </p>
        <Link className={styles.link} href="/recipes">
          {TEXT.backToBatches}
        </Link>
      </>
    );

  if (!v2) return <main className={styles.page}>{content}</main>;
  return (
    <main>
      <div className={`${v2Page.page} ${v2Styles.page}`}>{content}</div>
    </main>
  );
}
