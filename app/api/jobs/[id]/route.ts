import { handle, HttpError, json } from "@/lib/http";
import { peekViewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { assertOwns, jobView } from "@/lib/views";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/jobs/[id]">) => {
  const { id } = await ctx.params;
  const viewer = await peekViewer();
  if (!viewer) throw new HttpError(404, "We couldn't find that task.");
  const { data } = await supabaseAdmin().from("jobs").select("*").eq("id", id).maybeSingle();
  const job = assertOwns(data, viewer, "task");
  return json(await jobView(job));
});
