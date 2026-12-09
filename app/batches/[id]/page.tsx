import { redirect } from "next/navigation";
import { listReadings, loadBatch } from "../../../lib/batch/repository";
import { createClient } from "../../../lib/supabase/server";
import { loadTapSlot } from "../../../lib/tap/repository";
import { TEXT } from "./messages";
import { BatchEditor } from "./batch-editor";
import styles from "./batch.module.css";

export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const [batch, readings, tap] = await Promise.all([loadBatch(supabase, id), listReadings(supabase, id), loadTapSlot(supabase, id)]);

  return (
    <main className={styles.page}>
      {batch.status === "failed" || !readings ? (
        <p role="alert" className={styles.notice}>
          {TEXT.loadFailed}
        </p>
      ) : (
        <BatchEditor
          userId={user.id}
          batchId={id}
          server={batch.status === "found" ? { version: batch.version, body: batch.body, recipeId: batch.recipeId } : null}
          readings={readings}
          tapSlot={tap.status === "found" ? tap.slot : null}
        />
      )}
    </main>
  );
}
