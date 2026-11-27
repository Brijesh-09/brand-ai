import { z } from "zod";
import { handle, HttpError, json } from "@/lib/http";
import { BrandProfileSchema } from "@/lib/schemas";
import { peekViewer, requireViewer } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { brandView, currentBrandRow } from "@/lib/views";

export const GET = handle(async () => {
  const viewer = await peekViewer();
  if (!viewer) return json({ brand: null });
  return json({ brand: await brandView(await currentBrandRow(viewer)) });
});

const Patch = z.object({ profile: BrandProfileSchema, approved: z.boolean().optional() });

export const PATCH = handle(async (req: Request) => {
  const viewer = await requireViewer();
  const body = Patch.parse(await req.json());
  const row = await currentBrandRow(viewer);
  if (!row || row.status !== "ready") throw new HttpError(404, "Scan your website first.");
  const current = row.profile as { logoUrl: string | null } | null;

  // The logo can only be removed or point at a file uploaded for this brand.
  const logo = body.profile.logoUrl;
  if (logo && logo !== current?.logoUrl && !logo.startsWith(`brands/${row.id}/`)) {
    throw new HttpError(400, "Invalid logo reference.");
  }

  const { data, error } = await supabaseAdmin()
    .from("brands")
    .update({ profile: body.profile, approved: body.approved ?? row.approved })
    .eq("id", row.id)
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return json({ brand: await brandView(data) });
});
