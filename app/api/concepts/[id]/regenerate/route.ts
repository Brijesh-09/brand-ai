import { after } from "next/server";
import { handle, HttpError, json } from "@/lib/http";
import { createJob } from "@/lib/jobs";
import { REGENERATE_STEPS, runRegeneration } from "@/lib/pipeline/generate";
import { requireViewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { releaseUsage, reserveUsage } from "@/lib/usage";
import { assertOwns } from "@/lib/views";

export const maxDuration = 300;

export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/concepts/[id]/regenerate">) => {
  const { id } = await ctx.params;
  const viewer = await requireViewer();
  if (viewer.kind !== "user") throw new HttpError(403, "Create a free account to regenerate concepts.", "auth_required");
  const db = supabaseAdmin();
  const { data: concept } = await db.from("concepts").select("id, status, generation_id, generations(user_id, guest_id, brand_id)").eq("id", id).maybeSingle();
  const gen = assertOwns(concept?.generations as unknown as { user_id: string | null; guest_id: string | null; brand_id: string } | null, viewer, "concept");
  if (concept && !["succeeded", "failed"].includes(concept.status)) throw new HttpError(409, "This concept is still being created.");

  const usageId = await reserveUsage(viewer, "regenerate", 1, id);
  try {
    const jobId = await createJob({ kind: "regenerate", viewer, brandId: gen.brand_id, generationId: concept!.generation_id, steps: REGENERATE_STEPS });
    await db.from("concepts").update({ status: "directing", error: null }).eq("id", id);
    after(() => runRegeneration(jobId, id, usageId, viewer.subject));
    return json({ jobId });
  } catch (err) {
    await releaseUsage(usageId);
    throw err;
  }
});
