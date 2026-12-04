import Link from "next/link";
import { redirect } from "next/navigation";
import { buildShoppingList } from "../../../../lib/batch/shopping-list";
import { loadBatch } from "../../../../lib/batch/repository";
import { createClient } from "../../../../lib/supabase/server";
import { ShoppingListView } from "./list";
import { TEXT } from "./messages";
import styles from "./shopping-list.module.css";

export default async function ShoppingListPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const batch = await loadBatch(supabase, id);

  return (
    <main className={styles.page}>
      {batch.status === "found" ? (
        <ShoppingListView name={batch.body.recipe_snapshot.recipe.name} batchId={id} list={buildShoppingList(batch.body.recipe_snapshot.recipe)} />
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
      )}
    </main>
  );
}
