import { redirect } from "next/navigation";
import { safeNext } from "../../lib/auth/next";
import { createClient } from "../../lib/supabase/server";
import { isV2 } from "../ui-v2";
import { SignInForm } from "./sign-in-form";
import type { SignInNotice } from "./messages";

const NOTICES: Record<string, SignInNotice> = {
  auth: "network",
  closed: "closed",
  cancelled: "cancelled",
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string | string[] }> }) {
  const { error, next } = await searchParams;
  const supabase = await createClient();
  if (supabase) {
    const { data } = await supabase.auth.getUser();
    if (data.user) redirect("/recipes");
  }
  return (
    <SignInForm
      connected={supabase !== null}
      initialNotice={error ? (NOTICES[error] ?? "network") : null}
      next={safeNext(next)}
      v2={await isV2()}
    />
  );
}
