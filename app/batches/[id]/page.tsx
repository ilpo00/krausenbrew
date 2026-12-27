import { redirect } from "next/navigation";
import { listReadings, loadBatch } from "../../../lib/batch/repository";
import { createClient } from "../../../lib/supabase/server";
import { loadTapSlot } from "../../../lib/tap/repository";
import { isV2 } from "../../ui-v2";
import v2Page from "../../v2-page.module.css";
import { TEXT } from "./messages";
import { BatchEditor } from "./batch-editor";
import styles from "./batch.module.css";
import v2Styles from "./batch-v2.module.css";

export default async function BatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const [batch, readings, tap] = await Promise.all([loadBatch(supabase, id), listReadings(supabase, id), loadTapSlot(supabase, id)]);

  const v2 = await isV2();
  const content =
    batch.status === "failed" || !readings ? (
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
        v2={v2}
      />
    );

  if (!v2) return <main className={styles.page}>{content}</main>;
  return (
    <main>
      <div className={`${v2Page.page} ${v2Styles.page}`}>{content}</div>
    </main>
  );
}
