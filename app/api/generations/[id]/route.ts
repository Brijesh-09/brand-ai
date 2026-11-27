import { handle, HttpError, json } from "@/lib/http";
import { peekViewer } from "@/lib/security/identity";
import { generationView } from "@/lib/views";

export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/generations/[id]">) => {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, "We couldn't find that generation.");
  const viewer = await peekViewer();
  if (!viewer) throw new HttpError(404, "We couldn't find that generation.");
  return json(await generationView(id, viewer));
});
