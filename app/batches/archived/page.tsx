import { redirect } from "next/navigation";
import { listArchivedBatches } from "../../../lib/batch/repository";
import { createClient } from "../../../lib/supabase/server";
import { ArchivedList } from "./archived-list";
import styles from "./archived.module.css";

export default async function ArchivedBatchesPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");
  const archived = await listArchivedBatches(supabase);
  return (
    <main className={styles.page}>
      <ArchivedList batches={archived?.batches ?? null} userId={user.id} />
    </main>
  );
}
