import { handle, HttpError, json } from "@/lib/http";
import { ownerColumns, requireViewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { reserveUsage } from "@/lib/usage";
import { owns } from "@/lib/views";

/**
 * Continue a guest's finished scan on this device: copies only that brand profile (not the other
 * browser's posts, uploads or usage) to the current visitor. Metered like a scan to prevent abuse.
 */
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/scan/[jobId]/continue">) => {
  const { jobId } = await ctx.params;
  const viewer = await requireViewer();
  const db = supabaseAdmin();
  const { data: job } = await db.from("jobs").select("*").eq("id", jobId).maybeSingle();
  if (!job || job.kind !== "scan") throw new HttpError(404, "We couldn't find this scan.");
  if (owns(job, viewer)) return json({ brandId: job.brand_id });
  if (job.user_id) throw new HttpError(403, "This scan belongs to an account. Sign in to see it.", "sign_in");
  if (job.status !== "succeeded") throw new HttpError(409, "This scan hasn't finished yet.");

  // Already continued on this device: reuse that copy.
  const col = viewer.kind === "user" ? "user_id" : "guest_id";
  const val = viewer.kind === "user" ? viewer.userId : viewer.guestId;
  const { data: existing } = await db.from("brands").select("id").eq(col, val).eq("assets->>copiedFromJob", jobId).limit(1).maybeSingle();
  if (existing) return json({ brandId: existing.id });

  const { data: src } = await db.from("brands").select("*").eq("id", job.brand_id).maybeSingle();
  if (!src || src.status !== "ready" || !src.profile) throw new HttpError(404, "We couldn't find this scan.");

  const usageId = await reserveUsage(viewer, "scan");
  const assets = (src.assets as Record<string, unknown> | null) ?? null;
  const { data: copy, error } = await db
    .from("brands")
    .insert({
      ...ownerColumns(viewer),
      website_url: src.website_url,
      source: src.source,
      status: "ready",
      profile: src.profile,
      // Using the website's photos in designs needs this visitor's own consent.
      assets: { ...(assets ?? {}), photosAuthorized: false, copiedFromJob: jobId },
      ideas: src.ideas,
      goal: src.goal,
      region: src.region,
    })
    .select("id")
    .single();
  if (error) {
    await db.from("usage_events").delete().eq("id", usageId);
    throw new Error(error.message);
  }
  return json({ brandId: copy.id });
});
