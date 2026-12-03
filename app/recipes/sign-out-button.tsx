"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "../../lib/supabase/browser";
import styles from "./recipes.module.css";

export function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    await createClient()?.auth.signOut({ scope: "local" });
    router.push("/sign-in");
    router.refresh();
  }

  return (
    <button type="button" className={styles.signOut} disabled={busy} onClick={signOut}>
      Sign out
    </button>
  );
}
