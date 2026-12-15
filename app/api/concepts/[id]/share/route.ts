import { handle, json } from "@/lib/http";
import { peekViewer } from "@/lib/security/identity";
import { shareConcept, unshareConcept } from "@/lib/share";
import { track } from "@/lib/track";

/** Create (or return) the public link for one of the viewer's designs. */
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/concepts/[id]/share">) => {
  const { id } = await ctx.params;
  const viewer = await peekViewer();
  const { shareId, created } = await shareConcept(id, viewer);
  if (created) await track("share", viewer, { shareId });
  return json({ shareId });
});

/** Turn the public link off. */
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/concepts/[id]/share">) => {
  const { id } = await ctx.params;
  await unshareConcept(id, await peekViewer());
  return json({ shareId: null });
});
