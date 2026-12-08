"use client";

import { useRouter } from "next/navigation";
import type { SignInNotice } from "./messages";
import { SignInMethods } from "./sign-in-methods";
import styles from "./sign-in.module.css";

type Props = { connected: boolean; initialNotice: SignInNotice | null; next: string };

export function SignInForm({ connected, initialNotice, next }: Props) {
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
          next={next}
          onVerified={() => {
            router.push(next);
            router.refresh();
            return "leave";
          }}
        />
      </div>
    </main>
  );
}
