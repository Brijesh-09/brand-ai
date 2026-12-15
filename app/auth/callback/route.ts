import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/app/utils/supabase/server";
import { claimGuestWork } from "@/lib/claim";
import { verifyClaimToken } from "@/lib/security/identity";
import { trackSignup } from "@/lib/track";

function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
}

/** OAuth / PKCE email-link callback. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const next = safeNext(url.searchParams.get("next"));
  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      await trackSignup(data.user);
      await claimGuestWork(data.user.id, verifyClaimToken(url.searchParams.get("claim"))).catch(() => null);
      return NextResponse.redirect(new URL(next, url.origin));
    }
  }
  return NextResponse.redirect(new URL("/login?error=link", url.origin));
}
