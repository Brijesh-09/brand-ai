import "server-only";
import crypto from "node:crypto";
import { cache } from "react";
import { HttpError } from "@/lib/errors";
import { FORMATS, type BrandProfile, type ContentFormat, type SlideFile } from "@/lib/schemas";
import type { Viewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { assertOwns } from "@/lib/views";

export const SHARE_ID = /^[A-Za-z0-9_-]{16}$/;

/** What anyone with the link can see. Carries no account, storage path or internal id. */
export type SharedPost = {
  shareId: string;
  format: ContentFormat;
  topic: string;
  brandName: string | null;
  website: string | null;
  caption: string | null;
  hashtags: string[];
  version: number;
  slides: { width: number; height: number }[];
};

async function sharedRow(shareId: string) {
  if (!SHARE_ID.test(shareId)) return null;
  const { data } = await supabaseAdmin()
    .from("concepts")
    .select("caption, hashtags, slides, version, generations(format, topic, brands(profile, website_url))")
    .eq("share_id", shareId)
    .maybeSingle();
  const slides = (data?.slides as SlideFile[] | null) ?? [];
  if (!data || slides.length === 0) return null;
  const gen = data.generations as unknown as { format: ContentFormat; topic: string; brands: { profile: BrandProfile | null; website_url: string | null } | null } | null;
  if (!gen || !FORMATS.includes(gen.format)) return null;
  return { ...data, slides, gen };
}

function host(url: string | null | undefined) {
  try {
    return url ? new URL(url).hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}

/** Deduplicated per request: the page and its metadata both need it. */
export const sharedPost = cache(async (shareId: string): Promise<SharedPost | null> => {
  const row = await sharedRow(shareId);
  if (!row) return null;
  return {
    shareId,
    format: row.gen.format,
    topic: row.gen.topic,
    brandName: row.gen.brands?.profile?.businessName ?? null,
    website: host(row.gen.brands?.website_url),
    caption: (row.caption as string | null) ?? null,
    hashtags: (row.hashtags as string[]) ?? [],
    version: (row.version as number) ?? 1,
    slides: row.slides.map((s) => ({ width: s.width, height: s.height })),
  };
});

/** Storage path of one slide (1-based), only while the design is shared. */
export async function sharedSlidePath(shareId: string, slide: number) {
  const row = await sharedRow(shareId);
  return row?.slides[slide - 1]?.path ?? null;
}

async function ownedConcept(id: string, viewer: Viewer | null) {
  if (!viewer || !/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "We couldn't find that design.");
  const { data, error } = await supabaseAdmin().from("concepts").select("id, slides, share_id, generations(user_id, guest_id)").eq("id", id).maybeSingle();
  if (error?.code === "42703") throw new HttpError(503, "Share links aren't switched on yet.");
  if (error) throw new Error(error.message);
  assertOwns(data?.generations as unknown as { user_id: string | null; guest_id: string | null } | null, viewer, "design");
  return data!;
}

/** Make a design public and return its share id. Sharing twice keeps the same link. */
export async function shareConcept(id: string, viewer: Viewer | null): Promise<{ shareId: string; created: boolean }> {
  const concept = await ownedConcept(id, viewer);
  if (concept.share_id) return { shareId: concept.share_id as string, created: false };
  if (((concept.slides as SlideFile[]) ?? []).length === 0) throw new HttpError(409, "This design isn't ready to share yet.");
  const db = supabaseAdmin();
  const { data, error } = await db
    .from("concepts")
    .update({ share_id: crypto.randomBytes(12).toString("base64url"), shared_at: new Date().toISOString() })
    .eq("id", id)
    .is("share_id", null)
    .select("share_id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data) return { shareId: data.share_id as string, created: true };
  // Two clicks raced: use the link the other one made.
  const { data: winner } = await db.from("concepts").select("share_id").eq("id", id).single();
  return { shareId: winner!.share_id as string, created: false };
}

export async function unshareConcept(id: string, viewer: Viewer | null) {
  await ownedConcept(id, viewer);
  const { error } = await supabaseAdmin().from("concepts").update({ share_id: null, shared_at: null }).eq("id", id);
  if (error) throw new Error(error.message);
}
