import { generateIdeas } from "@/lib/ai/ideas";
import { handle, HttpError, json } from "@/lib/http";
import type { BrandProfile, ContentIdea } from "@/lib/schemas";
import { requireViewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { reserveUsage } from "@/lib/usage";
import { currentBrandRow } from "@/lib/views";

export const maxDuration = 120;

/** Refresh the five personalised content ideas for the current brand. */
export const POST = handle(async () => {
  const viewer = await requireViewer();
  const row = await currentBrandRow(viewer);
  if (!row || row.status !== "ready" || !row.profile) throw new HttpError(404, "Scan your website first.");
  await reserveUsage(viewer, "ideas");
  const previous = ((row.ideas as ContentIdea[]) ?? []).map((i) => i.title);
  const ideas = await generateIdeas(row.profile as BrandProfile, previous, viewer.subject, (row.goal as string | null) ?? null);
  await supabaseAdmin().from("brands").update({ ideas }).eq("id", row.id);
  return json({ ideas });
});
