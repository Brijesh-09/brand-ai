import { handle, HttpError, json } from "@/lib/http";
import { peekViewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { jobView, owns } from "@/lib/views";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/jobs/[id]">) => {
  const { id } = await ctx.params;
  const viewer = await peekViewer();
  const db = supabaseAdmin();
  const { data } = await db.from("jobs").select("*").eq("id", id).maybeSingle();
  if (data && viewer && owns(data, viewer)) return json(await jobView(data));

  // A guest's scan link opened on another device or browser: share its progress (nothing else) so
  // the scan can be continued there. The unguessable job id is the capability; ids stay private.
  if (data && data.kind === "scan" && !data.user_id && data.guest_id) {
    const view = await jobView(data);
    const { data: brand } = await db.from("brands").select("website_url").eq("id", data.brand_id).maybeSingle();
    return json({ ...view, brandId: null, generationId: null, shared: true, website: (brand?.website_url as string | null) ?? null });
  }
  if (data?.user_id) throw new HttpError(404, "This scan belongs to an account. Sign in to see it.", "sign_in");
  throw new HttpError(404, "We couldn't find that task.");
});
