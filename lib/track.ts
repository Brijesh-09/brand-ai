import "server-only";
import crypto from "node:crypto";
import { headers } from "next/headers";
import { after } from "next/server";
import { config } from "@/lib/config";
import type { Viewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type EventName = "visit" | "share_view" | "scan" | "scan_done" | "post" | "post_done" | "download" | "share" | "signup";

type Extra = { source?: string | null; shareId?: string | null };

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp|curl|wget|python|axios|node-fetch/i;

/** Signed in with an owner email (ADMIN_EMAILS): may open /stats, and is left out of the numbers. */
export function isAdmin(viewer: Viewer | null | undefined) {
  return viewer?.kind === "user" && !!viewer.email && config.admin.emails.includes(viewer.email.toLowerCase());
}

/**
 * Cookie-free visitor code: a keyed hash of the day, IP and browser. It changes every day and
 * can't be turned back into either, but links one visit's steps together.
 */
function visitorCode(h: Headers) {
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || h.get("cf-connecting-ip")?.trim() || "unknown";
  const day = new Date().toISOString().slice(0, 10);
  return crypto
    .createHmac("sha256", config.security.guestSecret ?? "")
    .update(`visitor:${day}:${ip}:${h.get("user-agent") ?? ""}`)
    .digest("hex")
    .slice(0, 32);
}

async function record(row: { name: EventName; visitor: string; subject: string | null; source: string | null; share_id: string }) {
  const { error } = await supabaseAdmin().from("events").insert(row);
  // 23505: this view or sign-up is already counted.
  if (error && error.code !== "23505") console.warn(`[track] ${row.name} not recorded: ${error.message}`);
}

/**
 * Record a funnel step after the response is sent. Never throws and never slows the request.
 * Returns a function that records a later step (e.g. "scan_done") for the same person.
 */
export async function track(name: EventName, viewer: Viewer | null, extra: Extra = {}): Promise<(next: EventName) => Promise<void>> {
  const skip = async () => {};
  try {
    if (!config.tracking.enabled || !config.security.guestSecret || isAdmin(viewer)) return skip;
    const h = await headers();
    if (BOT.test(h.get("user-agent") ?? "bot")) return skip;
    const base = { visitor: visitorCode(h), subject: viewer?.subject ?? null, source: extra.source || null, share_id: extra.shareId ?? "" };
    after(() => record({ name, ...base }).catch(() => {}));
    return (next) => record({ name: next, ...base }).catch(() => {});
  } catch {
    return skip;
  }
}

/** Record a sign-up the first time a new account reaches the app. Later sign-ins are ignored. */
export async function trackSignup(user: { id: string; email?: string | null; created_at: string }) {
  if (Date.now() - new Date(user.created_at).getTime() > 7 * 864e5) return;
  await track("signup", { kind: "user", userId: user.id, email: user.email ?? null, subject: `user:${user.id}`, ipHash: null });
}
