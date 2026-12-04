import Link from "next/link";
import { redirect } from "next/navigation";
import { loadBatch } from "../../../../lib/batch/repository";
import { createClient } from "../../../../lib/supabase/server";
import { BrewDayEditor } from "./brew-day-editor";
import { TEXT } from "./messages";
import styles from "./brew-day.module.css";

export default async function BrewDayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const batch = await loadBatch(supabase, id);

  return (
    <main className={styles.page}>
      {batch.status === "failed" ? (
        <>
          <p role="alert" className={styles.notice}>
            {TEXT.loadFailed}
          </p>
          <Link className={styles.link} href="/recipes">
            {TEXT.backToBatches}
          </Link>
        </>
      ) : (
        <BrewDayEditor
          userId={user.id}
          batchId={id}
          server={batch.status === "found" ? { version: batch.version, body: batch.body, recipeId: batch.recipeId } : null}
        />
      )}
    </main>
  );
}
