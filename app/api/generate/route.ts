import { after } from "next/server";
import { z } from "zod";
import { config } from "@/lib/config";
import { handle, HttpError, json } from "@/lib/http";
import { createJob } from "@/lib/jobs";
import { GENERATE_STEPS, runGeneration } from "@/lib/pipeline/generate";
import type { ContentIdea } from "@/lib/schemas";
import type { TrendPicks } from "@/lib/trends/personalize";
import { ownedUploads } from "@/lib/uploads/service";
import { UploadRoleSchema } from "@/lib/uploads/types";
import { ownerColumns, requireViewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { track } from "@/lib/track";
import { releaseUsage, reserveUsage } from "@/lib/usage";
import { currentBrandRow } from "@/lib/views";

export const maxDuration = 300;

const Body = z.object({
  topic: z.string().trim().min(3, "Describe your post topic in a few words.").max(300),
  format: z.enum(["single", "carousel", "story"]),
  ideaId: z.string().max(64).optional().nullable(),
  /** The user's own images and how to use each one. */
  uploads: z.array(z.object({ id: z.string().uuid(), role: UploadRoleSchema })).max(5).optional(),
});

export const POST = handle(async (req: Request) => {
  const body = Body.parse(await req.json());
  const viewer = await requireViewer();
  const brand = await currentBrandRow(viewer);
  if (!brand || brand.status !== "ready" || !brand.profile) throw new HttpError(400, "Scan your website first so we know your brand.");

  const isGuest = viewer.kind === "guest";
  if (isGuest && body.format !== "single") {
    const name = { carousel: "Carousels", story: "Stories" }[body.format];
    throw new HttpError(403, `${name} are available with a free account.`, "auth_required");
  }
  const count = isGuest ? Math.max(1, Math.min(config.limits.guestConceptsPerRequest, config.limits.conceptsPerRequest)) : config.limits.conceptsPerRequest;
  // Guests are metered per post; users per generation request.
  const usageId = await reserveUsage(viewer, "post", isGuest ? count : 1);

  try {
    // Ideas come from the brand's idea list or its personalised trend picks.
    const trendIdeas = ((brand.trend_picks as TrendPicks | null)?.picks ?? []).map((p) => p.idea);
    const idea = body.ideaId ? ([...((brand.ideas as ContentIdea[]) ?? []), ...trendIdeas].find((i) => i.id === body.ideaId) ?? null) : null;
    const db = supabaseAdmin();
    // Only the viewer's own uploads, in the order chosen.
    const owned = await ownedUploads(viewer, (body.uploads ?? []).map((u) => u.id));
    const uploads = owned.map((r) => ({ id: r.id, role: body.uploads!.find((u) => u.id === r.id)!.role }));
    const { data: gen, error } = await db
      .from("generations")
      .insert({ ...ownerColumns(viewer), brand_id: brand.id, format: body.format, topic: body.topic, idea, uploads, status: "queued" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const { error: cErr } = await db.from("concepts").insert(Array.from({ length: count }, (_, i) => ({ generation_id: gen.id, position: i })));
    if (cErr) throw new Error(cErr.message);
    await db.from("usage_events").update({ ref_id: gen.id }).eq("id", usageId);

    const jobId = await createJob({ kind: "generate", viewer, brandId: brand.id, generationId: gen.id, steps: GENERATE_STEPS });
    const then = await track("post", viewer);
    after(async () => {
      await runGeneration(jobId, gen.id, usageId, viewer.subject);
      const { data } = await db.from("generations").select("status").eq("id", gen.id).maybeSingle();
      if (data?.status === "succeeded" || data?.status === "partial") await then("post_done");
    });
    return json({ generationId: gen.id, jobId });
  } catch (err) {
    await releaseUsage(usageId);
    throw err;
  }
});
