import "server-only";
import { analyzeBrand } from "@/lib/ai/brand";
import { generateIdeas } from "@/lib/ai/ideas";
import { crawlWebsite } from "@/lib/crawl/crawl";
import { friendlyError, JobTracker } from "@/lib/jobs";
import { uploadPng } from "@/lib/storage";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const SCAN_STEPS = [
  { key: "discover", label: "Discovering your website" },
  { key: "pages", label: "Reading your key pages" },
  { key: "assets", label: "Extracting logo, colors and typography" },
  { key: "analyze", label: "Understanding your business and brand" },
  { key: "ideas", label: "Building your brand profile and content ideas" },
];

export async function runScan(jobId: string, brandId: string, url: URL, safetyId: string) {
  const job = new JobTracker(jobId);
  const db = supabaseAdmin();
  try {
    await job.start();
    await job.step("discover");
    const crawl = await crawlWebsite(url, async (stage) => job.step(stage));

    await job.step("analyze");
    const profile = await analyzeBrand(crawl, safetyId);

    await job.step("ideas");
    if (profile.logoUrl && crawl.logo) {
      profile.logoUrl = await uploadPng(`brands/${brandId}/logo.png`, crawl.logo.png);
    } else {
      profile.logoUrl = null;
    }
    // The visitor may have picked a goal while the scan was running.
    const { data: current } = await db.from("brands").select("goal").eq("id", brandId).single();
    const ideas = await generateIdeas(profile, [], safetyId, (current?.goal as string | null) ?? null).catch((err) => {
      console.warn("[scan] ideas failed", err);
      return null;
    });

    const { error } = await db
      .from("brands")
      .update({
        status: "ready",
        website_url: crawl.finalUrl,
        profile,
        ideas,
        assets: {
          logoSource: crawl.logo?.source ?? null,
          colorCandidates: crawl.colorCandidates.slice(0, 12).map((c) => c.hex),
          logoColors: crawl.logoColors,
          fontsDetected: crawl.fontCandidates.map((f) => f.family),
          pages: crawl.pages.map((p) => p.url),
          usedFirecrawl: crawl.usedFirecrawl,
        },
      })
      .eq("id", brandId);
    if (error) throw new Error(`Could not save brand: ${error.message}`);
    await job.succeed();
  } catch (err) {
    console.error("[scan] failed", err);
    await db.from("brands").update({ status: "failed" }).eq("id", brandId);
    await job.fail(friendlyError(err));
  }
}
