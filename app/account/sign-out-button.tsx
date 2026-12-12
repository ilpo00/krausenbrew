"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { signOut } from "../../lib/auth/sign-out";
import { createClient } from "../../lib/supabase/browser";
import styles from "./account.module.css";

export function SignOutButton({ scope, label }: { scope: "local" | "global"; label: string }) {
  const router = useRouter();
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function press() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailed(false);
    const done = await signOut(createClient(), scope, () => {
      router.push("/sign-in");
      router.refresh();
    });
    if (!done) {
      running.current = false;
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className={styles.button} aria-disabled={busy} onClick={press}>
        {label}
      </button>
      {failed && (
        <p role="alert" className={styles.alert}>
          Couldn&apos;t sign out. Try again.
        </p>
      )}
    </div>
  );
}
