import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { listWaterProfiles } from "../../lib/water/repository";
import { MESSAGES } from "./messages";
import { WaterView } from "./water-view";
import styles from "./water.module.css";

export default async function WaterPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const profiles = await listWaterProfiles(supabase);

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Water profiles</h1>
      {profiles ? (
        <WaterView initial={profiles} />
      ) : (
        <p role="alert" className={styles.notice}>
          {MESSAGES.loadFailed}
        </p>
      )}
    </main>
  );
}
