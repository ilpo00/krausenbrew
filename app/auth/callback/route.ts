import { NextResponse } from "next/server";
import { createClient } from "../../../lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const failure = (error: string) => NextResponse.redirect(new URL(`/sign-in?error=${error}`, origin));

  if (searchParams.get("error_code") === "signup_disabled") return failure("closed");
  if (searchParams.get("error") === "access_denied") return failure("cancelled");
  if (!code) return failure("auth");

  const supabase = await createClient();
  if (!supabase) return failure("auth");
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return failure(error.code === "signup_disabled" ? "closed" : "auth");

  return NextResponse.redirect(new URL("/recipes", origin));
}
