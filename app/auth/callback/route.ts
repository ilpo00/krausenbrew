import { NextResponse } from "next/server";
import { NEXT_COOKIE, safeNext } from "../../../lib/auth/next";
import { createClient } from "../../../lib/supabase/server";

function cookieNext(request: Request): string {
  const raw = request.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((part) => part.startsWith(`${NEXT_COOKIE}=`))
    ?.slice(NEXT_COOKIE.length + 1);
  try {
    return safeNext(raw === undefined ? undefined : decodeURIComponent(raw));
  } catch {
    return safeNext(undefined);
  }
}

function clearNext(response: NextResponse): NextResponse {
  response.headers.append("set-cookie", `${NEXT_COOKIE}=; Path=/auth/callback; Max-Age=0`);
  return response;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const failure = (error: string) => clearNext(NextResponse.redirect(new URL(`/sign-in?error=${error}`, origin)));

  if (searchParams.get("error_code") === "signup_disabled") return failure("closed");
  if (searchParams.get("error") === "access_denied") return failure("cancelled");
  if (!code) return failure("auth");

  const supabase = await createClient();
  if (!supabase) return failure("auth");
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return failure(error.code === "signup_disabled" ? "closed" : "auth");

  const target = new URL(cookieNext(request), origin);
  return clearNext(NextResponse.redirect(target.origin === origin ? target : new URL("/recipes", origin)));
}
