import { redirect } from "next/navigation";
import { previewVolumes } from "../../lib/equipment/preview";
import { loadOrCreateProfile } from "../../lib/equipment/repository";
import { createClient } from "../../lib/supabase/server";
import { EquipmentForm } from "./equipment-form";
import { MESSAGES } from "./messages";
import styles from "./equipment.module.css";

export default async function EquipmentPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in");

  const profile = await loadOrCreateProfile(supabase);

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>{profile ? profile.name : "Your equipment"}</h1>
      {profile ? (
        <EquipmentForm
          id={profile.id}
          initialVersion={profile.version}
          initialBody={profile.body}
          initialVolumes={previewVolumes(profile.body)}
        />
      ) : (
        <p role="alert" className={styles.notice}>
          {MESSAGES.loadFailed}
        </p>
      )}
    </main>
  );
}
