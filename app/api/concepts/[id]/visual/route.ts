import { after } from "next/server";
import { handle, HttpError, json } from "@/lib/http";
import { createJob } from "@/lib/jobs";
import { runVisualSwap, VISUAL_STEPS, VisualSwapSchema } from "@/lib/pipeline/visual";
import { requireViewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { releaseUsage, reserveUsage } from "@/lib/usage";
import { assertOwns } from "@/lib/views";

export const maxDuration = 300;

/** Replace or regenerate only the visual(s) of a concept, keeping its text, layout and branding. */
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/concepts/[id]/visual">) => {
  const { id } = await ctx.params;
  const swap = VisualSwapSchema.parse(await req.json());
  const viewer = await requireViewer();
  if (viewer.kind !== "user") throw new HttpError(403, "Create a free account to change visuals.", "auth_required");
  const db = supabaseAdmin();
  const { data: concept } = await db.from("concepts").select("id, status, generation_id, generations(user_id, guest_id, brand_id)").eq("id", id).maybeSingle();
  const gen = assertOwns(concept?.generations as unknown as { user_id: string | null; guest_id: string | null; brand_id: string } | null, viewer, "concept");
  if (concept && concept.status !== "succeeded") throw new HttpError(409, "This concept is still being created.");

  const usageId = await reserveUsage(viewer, "visual", 1, id);
  try {
    const jobId = await createJob({ kind: "regenerate", viewer, brandId: gen.brand_id, generationId: concept!.generation_id, steps: VISUAL_STEPS });
    await db.from("concepts").update({ status: "imaging", error: null }).eq("id", id);
    after(() => runVisualSwap(jobId, id, usageId, swap, viewer.subject));
    return json({ jobId });
  } catch (err) {
    await releaseUsage(usageId);
    throw err;
  }
});
