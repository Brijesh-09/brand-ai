import { z } from "zod";
import { handle, HttpError, json } from "@/lib/http";
import { peekViewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { currentBrandRow } from "@/lib/views";

const Body = z.object({ authorized: z.boolean() });

/** Authorize (or revoke) reuse of the photos found on the brand's own website. */
export const PUT = handle(async (req: Request) => {
  const { authorized } = Body.parse(await req.json());
  const viewer = await peekViewer();
  if (!viewer) throw new HttpError(404, "Scan your website first.");
  const row = await currentBrandRow(viewer);
  if (!row) throw new HttpError(404, "Scan your website first.");
  const assets = { ...((row.assets as Record<string, unknown>) ?? {}), photosAuthorized: authorized };
  const { error } = await supabaseAdmin().from("brands").update({ assets }).eq("id", row.id);
  if (error) throw new Error(error.message);
  return json({ authorized });
});
