import { handle, json } from "@/lib/http";
import { requireViewer } from "@/lib/security/identity";
import { deleteUpload } from "@/lib/uploads/service";

export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/uploads/[id]">) => {
  const { id } = await ctx.params;
  const viewer = await requireViewer();
  await deleteUpload(viewer, id);
  return json({ ok: true });
});
