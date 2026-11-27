import { z } from "zod";
import { GOAL_IDS } from "@/lib/goals";
import { handle, HttpError, json } from "@/lib/http";
import { peekViewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { currentBrandRow } from "@/lib/views";

const Body = z.object({ goal: z.enum(GOAL_IDS) });

/** Set the brand's primary goal. Works while the scan is still running. */
export const PUT = handle(async (req: Request) => {
  const { goal } = Body.parse(await req.json());
  const viewer = await peekViewer();
  if (!viewer) throw new HttpError(404, "Scan your website first.");
  const row = await currentBrandRow(viewer);
  if (!row) throw new HttpError(404, "Scan your website first.");
  const { error } = await supabaseAdmin().from("brands").update({ goal }).eq("id", row.id);
  if (error) throw new Error(error.message);
  return json({ goal, status: row.status });
});
