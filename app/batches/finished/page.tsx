import { redirect } from "next/navigation";
import { listFinishedBatches } from "../../../lib/batch/repository";
import { createClient } from "../../../lib/supabase/server";
import { isV2 } from "../../ui-v2";
import v2Page from "../../v2-page.module.css";
import { FinishedList } from "./finished-list";
import styles from "./finished.module.css";
import v2Styles from "./finished-v2.module.css";

export default async function FinishedBatchesPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const v2 = await isV2();
  const content = <FinishedList batches={await listFinishedBatches(supabase)} v2={v2} />;

  if (!v2) return <main className={styles.page}>{content}</main>;
  return (
    <main>
      <div className={`${v2Page.page} ${v2Styles.page}`}>{content}</div>
    </main>
  );
}
