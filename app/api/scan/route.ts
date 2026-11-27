import { after } from "next/server";
import { z } from "zod";
import { config } from "@/lib/config";
import { handle, json } from "@/lib/http";
import { createJob } from "@/lib/jobs";
import { runScan, SCAN_STEPS } from "@/lib/pipeline/scan";
import { ownerColumns, requireViewer } from "@/lib/security/identity";
import { normalizeWebsiteUrl } from "@/lib/security/url";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { reserveUsage } from "@/lib/usage";

export const maxDuration = 300;

const Body = z.object({ url: z.string().max(2048) });

export const POST = handle(async (req: Request) => {
  const { url: raw } = Body.parse(await req.json());
  const url = normalizeWebsiteUrl(raw);
  const viewer = await requireViewer();
  await reserveUsage(viewer, "scan");

  const { data: brand, error } = await supabaseAdmin()
    .from("brands")
    .insert({ ...ownerColumns(viewer), website_url: url.toString(), source: "scan", status: "scanning" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);

  const jobId = await createJob({ kind: "scan", viewer, brandId: brand.id, steps: SCAN_STEPS });
  after(() => runScan(jobId, brand.id, url, viewer.subject));
  return json({ jobId, brandId: brand.id, firecrawl: !!config.firecrawl.apiKey });
});
