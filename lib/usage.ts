import "server-only";
import { config } from "@/lib/config";
import { HttpError } from "@/lib/errors";
import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Viewer } from "@/lib/security/identity";

export type UsageKind = "scan" | "ideas" | "post" | "regenerate" | "upload" | "visual";

const DAY = "1 day";
const MONTH = "30 days";
const FOREVER = "100 years";

type Rule = { subjectLimit: number | null; ipLimit: number | null; window: string; message: string; code: string };

function rule(viewer: Viewer, kind: UsageKind): Rule {
  const L = config.limits;
  if (viewer.kind === "guest") {
    switch (kind) {
      case "post":
        return {
          subjectLimit: L.guestPosts,
          ipLimit: L.guestPostsPerIpPerDay,
          window: FOREVER,
          code: "guest_limit",
          message: `You've used your ${L.guestPosts} free posts. Create a free account to keep creating.`,
        };
      case "scan":
        return {
          subjectLimit: L.guestScansPerIpPerDay,
          ipLimit: L.guestScansPerIpPerDay,
          window: DAY,
          code: "scan_limit",
          message: "You've reached today's scan limit. Create a free account to scan more websites.",
        };
      case "ideas":
        return { subjectLimit: L.ideasPerDay, ipLimit: L.ideasPerDay * 2, window: DAY, code: "ideas_limit", message: "Idea limit reached for today." };
      case "regenerate":
        return { subjectLimit: 0, ipLimit: 0, window: DAY, code: "auth_required", message: "Create a free account to regenerate concepts." };
      case "upload":
        return { subjectLimit: L.guestUploadsPerDay, ipLimit: L.guestUploadsPerDay * 2, window: DAY, code: "upload_limit", message: "Upload limit reached for today. Create a free account to upload more." };
      case "visual":
        return { subjectLimit: 0, ipLimit: 0, window: DAY, code: "auth_required", message: "Create a free account to change visuals." };
    }
  }
  switch (kind) {
    case "post":
      return { subjectLimit: L.userGenerationsPerMonth, ipLimit: null, window: MONTH, code: "user_limit", message: "You've reached this month's beta generation limit." };
    case "regenerate":
      return { subjectLimit: L.userRegenerationsPerMonth, ipLimit: null, window: MONTH, code: "user_limit", message: "You've reached this month's regeneration limit." };
    case "scan":
      return { subjectLimit: L.userScansPerDay, ipLimit: null, window: DAY, code: "scan_limit", message: "You've reached today's scan limit." };
    case "ideas":
      return { subjectLimit: L.ideasPerDay, ipLimit: null, window: DAY, code: "ideas_limit", message: "Idea limit reached for today." };
    case "upload":
      return { subjectLimit: L.userUploadsPerDay, ipLimit: null, window: DAY, code: "upload_limit", message: "Upload limit reached for today." };
    case "visual":
      return { subjectLimit: L.userVisualSwapsPerDay, ipLimit: null, window: DAY, code: "user_limit", message: "You've reached today's limit for changing visuals." };
  }
}

/**
 * Reserve usage atomically in Postgres before doing expensive work.
 * Guests are limited per signed guest id AND per hashed IP; users per account.
 * For users, a "post" unit is one generation request; for guests, one rendered post.
 */
export async function reserveUsage(viewer: Viewer, kind: UsageKind, units = 1, refId?: string) {
  const r = rule(viewer, kind);
  const { data, error } = await supabaseAdmin().rpc("reserve_usage", {
    p_subject: viewer.subject,
    p_user_id: viewer.kind === "user" ? viewer.userId : null,
    p_ip_hash: viewer.ipHash,
    p_kind: kind,
    p_units: units,
    p_subject_limit: r.subjectLimit,
    p_ip_limit: viewer.kind === "guest" ? r.ipLimit : null,
    p_window: r.window,
    p_ip_window: DAY,
    p_ref_id: refId ?? null,
  });
  if (error) throw new Error(`Usage reservation failed: ${error.message}`);
  if (!data) throw new HttpError(429, r.message, r.code);
  return data as string;
}

/** Give usage back when the work it paid for failed completely. */
export async function releaseUsage(id: string | null | undefined) {
  if (!id) return;
  await supabaseAdmin().from("usage_events").delete().eq("id", id);
}

async function used(viewer: Viewer, kind: UsageKind, window: string) {
  const since = new Date(Date.now() - (window === DAY ? 864e5 : window === MONTH ? 30 * 864e5 : 100 * 365 * 864e5));
  const { data, error } = await supabaseAdmin()
    .from("usage_events")
    .select("units")
    .eq("subject", viewer.subject)
    .eq("kind", kind)
    .gte("created_at", since.toISOString());
  if (error) throw new Error(error.message);
  return (data ?? []).reduce((s, r) => s + (r.units as number), 0);
}

export type UsageSummary = {
  kind: "guest" | "user";
  posts: { used: number; limit: number; unit: "posts" | "generations"; period: "lifetime" | "30 days" };
  regenerations: { used: number; limit: number } | null;
};

export async function usageSummary(viewer: Viewer): Promise<UsageSummary> {
  if (viewer.kind === "guest") {
    return {
      kind: "guest",
      posts: { used: await used(viewer, "post", FOREVER), limit: config.limits.guestPosts, unit: "posts", period: "lifetime" },
      regenerations: null,
    };
  }
  const [posts, regen] = await Promise.all([used(viewer, "post", MONTH), used(viewer, "regenerate", MONTH)]);
  return {
    kind: "user",
    posts: { used: posts, limit: config.limits.userGenerationsPerMonth, unit: "generations", period: "30 days" },
    regenerations: { used: regen, limit: config.limits.userRegenerationsPerMonth },
  };
}
