"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "../../lib/supabase/browser";
import styles from "./recipes.module.css";

export function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signOut() {
    setBusy(true);
    setFailed(false);
    const result = await createClient()?.auth.signOut({ scope: "local" });
    if (result?.error) {
      setFailed(true);
      setBusy(false);
      return;
    }
    router.push("/sign-in");
    router.refresh();
  }

  return (
    <div>
      <button type="button" className={styles.signOut} disabled={busy} onClick={signOut}>
        Sign out
      </button>
      {failed && <p role="alert">Couldn&apos;t sign out. Try again.</p>}
    </div>
  );
}
