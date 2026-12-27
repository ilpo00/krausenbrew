import { redirect } from "next/navigation";
import { previewVolumes } from "../../lib/equipment/preview";
import { loadOrCreateProfile } from "../../lib/equipment/repository";
import { createClient } from "../../lib/supabase/server";
import { isV2 } from "../ui-v2";
import v2Page from "../v2-page.module.css";
import { EquipmentForm } from "./equipment-form";
import { MESSAGES } from "./messages";
import styles from "./equipment.module.css";
import v2Styles from "./equipment-v2.module.css";

export default async function EquipmentPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const profile = await loadOrCreateProfile(supabase);

  const v2 = await isV2();
  const content = (
    <>
      <h1 className={styles.title}>{profile ? profile.name : "Your equipment"}</h1>
      {profile ? (
        <EquipmentForm
          id={profile.id}
          initialVersion={profile.version}
          initialBody={profile.body}
          initialVolumes={previewVolumes(profile.body)}
          v2={v2}
        />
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
