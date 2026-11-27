import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Refreshes the Supabase auth session on every matched request (called from proxy.ts). */
export const updateSession = async (request: NextRequest) => {
  let supabaseResponse = NextResponse.next({ request });
  if (!supabaseUrl || !supabaseKey) return supabaseResponse;

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
      },
    },
  });

  // Do not remove: this revalidates the auth token and rotates cookies when needed.
  await supabase.auth.getClaims();

  return supabaseResponse;
};

/** @deprecated kept for backwards compatibility with the original boilerplate export. */
export const createClient = updateSession;
