import { z } from "zod";
import { handle } from "@/lib/http";
import { peekViewer } from "@/lib/security/identity";
import { SHARE_ID, sharedPost } from "@/lib/share";
import { track } from "@/lib/track";

const Body = z.object({
  name: z.enum(["visit", "share_view"]),
  source: z.string().max(200).optional().nullable(),
  shareId: z.string().regex(SHARE_ID).optional().nullable(),
});

/** Page views, reported by the browser. Every other step is recorded on the server where it happens. */
export const POST = handle(async (req: Request) => {
  const body = Body.parse(await req.json());
  const done = new Response(null, { status: 204 });
  if (body.name === "share_view" && !(body.shareId && (await sharedPost(body.shareId)))) return done;
  const source = (body.source ?? "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 60);
  await track(body.name, await peekViewer(), { source, shareId: body.name === "share_view" ? body.shareId : null });
  return done;
});
