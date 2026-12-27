import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { listWaterProfiles } from "../../lib/water/repository";
import { isV2 } from "../ui-v2";
import v2Page from "../v2-page.module.css";
import { MESSAGES } from "./messages";
import { WaterView } from "./water-view";
import styles from "./water.module.css";
import v2Styles from "./water-v2.module.css";

export default async function WaterPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const profiles = await listWaterProfiles(supabase);

  const v2 = await isV2();
  const content = (
    <>
      <h1 className={styles.title}>Water profiles</h1>
      {profiles ? (
        <WaterView initial={profiles} v2={v2} />
      ) : (
        <p role="alert" className={styles.notice}>
          {MESSAGES.loadFailed}
        </p>
      )}
    </>
  );

  if (!v2) return <main className={styles.page}>{content}</main>;
  return (
    <main>
      <div className={`${v2Page.page} ${v2Styles.page}`}>{content}</div>
    </main>
  );
}
