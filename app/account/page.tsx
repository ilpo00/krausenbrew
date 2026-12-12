import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "../../lib/supabase/server";
import { DownloadButton } from "./download-button";
import { SignOutButton } from "./sign-out-button";
import styles from "./account.module.css";

export default async function AccountPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in?next=/account");

  const { data, error } = await supabase.auth.getClaims();
  if (!data) throw error ?? new Error("No session claims");
  const google = data.claims.amr?.some((entry) => (typeof entry === "string" ? entry : entry.method) === "oauth");

  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Account</h1>
      <dl className={styles.identity}>
        <dt>Email</dt>
        <dd>{user.email}</dd>
        <dt>Signed in with</dt>
        <dd>{google ? "Google" : "Email code"}</dd>
      </dl>
      <div className={styles.actions}>
        <SignOutButton scope="local" label="Sign out" />
        <SignOutButton scope="global" label="Sign out everywhere" />
      </div>
      <h2 className={styles.subtitle}>Your setup</h2>
      <div className={styles.actions}>
        <Link href="/equipment" className={styles.link}>
          Equipment
        </Link>
        <Link href="/water" className={styles.link}>
          Water
        </Link>
      </div>
      <h2 className={styles.subtitle}>Your data</h2>
      <DownloadButton />
    </main>
  );
}
