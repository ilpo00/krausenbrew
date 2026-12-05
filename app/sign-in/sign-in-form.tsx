"use client";

import { useRouter } from "next/navigation";
import type { SignInNotice } from "./messages";
import { SignInMethods } from "./sign-in-methods";
import styles from "./sign-in.module.css";

type Props = { connected: boolean; initialNotice: SignInNotice | null };

export function SignInForm({ connected, initialNotice }: Props) {
  const router = useRouter();
  return (
    <main className={styles.page}>
      <div className={styles.card}>
        <h1 className={styles.title}>Krausenbrew</h1>
        {!connected && (
          <p role="status" className={styles.notice}>
            Sign-in isn&apos;t set up on this site yet.
          </p>
        )}
        <SignInMethods
          connected={connected}
          initialNotice={initialNotice}
          onVerified={() => {
            router.push("/recipes");
            router.refresh();
            return "leave";
          }}
        />
      </div>
    </main>
  );
}
