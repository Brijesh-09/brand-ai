import { after } from "next/server";
import { z } from "zod";
import { config } from "@/lib/config";
import { handle, HttpError, json } from "@/lib/http";
import { createJob } from "@/lib/jobs";
import { GENERATE_STEPS, runGeneration } from "@/lib/pipeline/generate";
import type { ContentIdea } from "@/lib/schemas";
import { ownerColumns, requireViewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { releaseUsage, reserveUsage } from "@/lib/usage";
import { currentBrandRow } from "@/lib/views";

export const maxDuration = 300;

const Body = z.object({
  topic: z.string().trim().min(3, "Describe your post topic in a few words.").max(300),
  format: z.enum(["single", "carousel"]),
  ideaId: z.string().max(64).optional().nullable(),
});

export const POST = handle(async (req: Request) => {
  const body = Body.parse(await req.json());
  const viewer = await requireViewer();
  const brand = await currentBrandRow(viewer);
  if (!brand || brand.status !== "ready" || !brand.profile) throw new HttpError(400, "Scan your website first so we know your brand.");

  const isGuest = viewer.kind === "guest";
  if (isGuest && body.format === "carousel") {
    throw new HttpError(403, "Carousels are available with a free account.", "auth_required");
  }
  const count = isGuest ? Math.max(1, Math.min(config.limits.guestConceptsPerRequest, config.limits.conceptsPerRequest)) : config.limits.conceptsPerRequest;
  // Guests are metered per post; users per generation request.
  const usageId = await reserveUsage(viewer, "post", isGuest ? count : 1);

  try {
    const idea = body.ideaId ? ((brand.ideas as ContentIdea[]) ?? []).find((i) => i.id === body.ideaId) ?? null : null;
    const db = supabaseAdmin();
    const { data: gen, error } = await db
      .from("generations")
      .insert({ ...ownerColumns(viewer), brand_id: brand.id, format: body.format, topic: body.topic, idea, status: "queued" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    const { error: cErr } = await db.from("concepts").insert(Array.from({ length: count }, (_, i) => ({ generation_id: gen.id, position: i })));
    if (cErr) throw new Error(cErr.message);
    await db.from("usage_events").update({ ref_id: gen.id }).eq("id", usageId);

    const jobId = await createJob({ kind: "generate", viewer, brandId: brand.id, generationId: gen.id, steps: GENERATE_STEPS });
    after(() => runGeneration(jobId, gen.id, usageId, viewer.subject));
    return json({ generationId: gen.id, jobId });
  } catch (err) {
    await releaseUsage(usageId);
    throw err;
  }
});
