import { redirect } from "next/navigation";
import { listFinishedBatches } from "../../../lib/batch/repository";
import { createClient } from "../../../lib/supabase/server";
import { FinishedList } from "./finished-list";
import styles from "./finished.module.css";

export default async function FinishedBatchesPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  return (
    <main className={styles.page}>
      <FinishedList batches={await listFinishedBatches(supabase)} />
    </main>
  );
}
