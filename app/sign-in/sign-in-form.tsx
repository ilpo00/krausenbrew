"use client";

import { useRouter } from "next/navigation";
import type { SignInNotice } from "./messages";
import { SignInMethods } from "./sign-in-methods";
import styles from "./sign-in.module.css";
import pub from "../public-v2.module.css";
import v2Page from "../v2-page.module.css";

type Props = { connected: boolean; initialNotice: SignInNotice | null; next: string; v2?: boolean };

export function SignInForm({ connected, initialNotice, next, v2 = false }: Props) {
  const router = useRouter();
  return (
    <main className={v2 ? `${v2Page.page} ${pub.page} ${pub.signIn}` : styles.page}>
      <div className={v2 ? pub.signInCard : styles.card}>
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
