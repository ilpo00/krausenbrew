import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { displayName } from "../../lib/account/display-name";
import { createClient } from "../../lib/supabase/server";
import { parseUi, UI_COOKIE } from "../../lib/ui-version";
import { UiSwitch } from "../ui-switch";
import v2Page from "../v2-page.module.css";
import { Appearance } from "./appearance";
import { DeleteAccount } from "./delete-account";
import { DisplayNameForm } from "./display-name-form";
import { DownloadButton } from "./download-button";
import { RaptSection } from "./rapt-section";
import { SignOutButton } from "./sign-out-button";
import styles from "./account.module.css";
import v2Styles from "./account-v2.module.css";

export default async function AccountPage() {
  const supabase = await createClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!supabase || !user) redirect("/sign-in?next=/account");

  const { data, error } = await supabase.auth.getClaims();
  if (!data) throw error ?? new Error("No session claims");
  const google = data.claims.amr?.some((entry) => (typeof entry === "string" ? entry : entry.method) === "oauth");

  const ui = parseUi((await cookies()).get(UI_COOKIE)?.value);

  const signedInWith = google ? "Google" : "Email code";
  const heading = <h1 className={styles.title}>Account</h1>;
  const name = <DisplayNameForm initial={displayName(user.user_metadata)} />;
  const signOut = <SignOutButton scope="local" label="Sign out" />;
  const signOutEverywhere = <SignOutButton scope="global" label="Sign out everywhere" />;
  const setupLinks = (
    <div className={styles.actions}>
      <Link href="/equipment" className={styles.link}>
        Equipment
      </Link>
      <Link href="/water" className={styles.link}>
        Water
      </Link>
    </div>
  );
  const link = await supabase.from("rapt_link").select("last_seen_at, last_result").maybeSingle();
  const rapt = link.error ? null : (
    <RaptSection userId={user.id} initial={link.data ? { lastSeenAt: link.data.last_seen_at, lastResult: link.data.last_result } : null} />
  );
  const deletion = (
    <>
      <h2 className={styles.subtitle}>Delete account</h2>
      <DeleteAccount userId={user.id} />
    </>
  );

  if (ui !== "2")
    return (
      <main className={styles.page}>
        {heading}
        <dl className={styles.identity}>
          <dt>Email</dt>
          <dd>{user.email}</dd>
          <dt>Signed in with</dt>
          <dd>{signedInWith}</dd>
        </dl>
        {name}
        <div className={styles.actions}>
          {signOut}
          {signOutEverywhere}
        </div>
        <h2 className={styles.subtitle}>Your setup</h2>
        {setupLinks}
        <Appearance />
        <UiSwitch initial={ui} />
        <h2 className={styles.subtitle}>Your data</h2>
        <DownloadButton />
        {rapt}
        {deletion}
      </main>
    );
  return (
    <main>
      <div className={`${v2Page.page} ${v2Styles.page}`}>
        {heading}
        <dl className={styles.identity}>
          <dt>Email</dt>
          <dd>{user.email}</dd>
        </dl>
        {name}
        <div className={styles.actions}>
          {signOut}
          <DownloadButton />
        </div>
        <div className={v2Styles.newLook}>
          <UiSwitch initial={ui} />
        </div>
        <details className={v2Styles.details}>
          <summary>Details</summary>
          <dl className={styles.identity}>
            <dt>Signed in with</dt>
            <dd>{signedInWith}</dd>
          </dl>
          {signOutEverywhere}
          {setupLinks}
          {rapt}
          <Appearance />
        </details>
        {deletion}
      </div>
    </main>
  );
}
