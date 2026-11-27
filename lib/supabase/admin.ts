import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config } from "@/lib/config";

let admin: SupabaseClient | null = null;

/** Service-role client. Server only: bypasses RLS, so every caller must enforce ownership. */
export function supabaseAdmin(): SupabaseClient {
  if (admin) return admin;
  const { url, secretKey } = config.supabase;
  if (!url || !secretKey) {
    throw new ConfigError(
      "Supabase is not fully configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.",
    );
  }
  admin = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}

export class ConfigError extends Error {
  status = 503;
}
