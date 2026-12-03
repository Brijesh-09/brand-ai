import "server-only";
import { proofread } from "@/lib/ai/concepts";
import { config } from "@/lib/config";
import { directDesigns, type BrandPhoto, type RecentDesign } from "@/lib/design/director";
import { produceDesign, startAssets } from "@/lib/design/produce";
import type { ResolvedAssets } from "@/lib/design/assets";
import { isDesignDirection, type DesignDirection } from "@/lib/design/spec";
import { stockEnabled } from "@/lib/design/stock";
import { friendlyError, JobTracker } from "@/lib/jobs";
import type { BrandProfile, ContentFormat, ContentIdea } from "@/lib/schemas";
import { downloadFile } from "@/lib/storage";
import { generationUploads } from "@/lib/uploads/service";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { releaseUsage } from "@/lib/usage";

export const GENERATE_STEPS = [
  { key: "direct", label: "Choosing a design theme and creative direction" },
  { key: "copy", label: "Proofreading and fact-checking the copy" },
  { key: "images", label: "Sourcing on-brand imagery" },
  { key: "render", label: "Designing, checking and fixing details" },
];

export const REGENERATE_STEPS = [
  { key: "direct", label: "Exploring a fresh design direction" },
  { key: "copy", label: "Proofreading and fact-checking" },
  { key: "images", label: "Sourcing imagery" },
  { key: "render", label: "Designing and checking" },
];

type GenerationRow = {
  id: string;
  user_id: string | null;
  guest_id: string | null;
  brand_id: string;
  format: ContentFormat;
  topic: string;
  idea: ContentIdea | null;
};

type BrandAssets = { photos?: (Omit<BrandPhoto, "index"> & { usable?: boolean })[]; photosAuthorized?: boolean } | null;

export async function loadContext(generationId: string) {
  const db = supabaseAdmin();
  const { data: gen, error } = await db.from("generations").select("*").eq("id", generationId).single();
  if (error || !gen) throw new Error("Generation not found");
  const { data: brand } = await db.from("brands").select("profile, goal, assets").eq("id", gen.brand_id).single();
  const profile = brand?.profile as BrandProfile | null;
  if (!profile) throw new Error("Brand profile missing");
  let logoPng: Buffer | null = null;
  if (profile.logoUrl) logoPng = await downloadFile(profile.logoUrl).catch(() => null);

  // The brand's own website photos, only when the user has authorized their use.
  const assets = brand?.assets as BrandAssets;
  const photos: BrandPhoto[] = assets?.photosAuthorized
    ? (assets.photos ?? []).filter((p) => p.usable !== false).map((p, index) => ({ index, path: p.path, width: p.width, height: p.height, description: p.description }))
    : [];

  // Recent designs for this brand, so new concepts don't repeat the same theme + layout.
  const { data: recentRows } = await db
    .from("concepts")
    .select("direction, generations!inner(brand_id, created_at, id)")
    .eq("generations.brand_id", gen.brand_id)
    .neq("generation_id", gen.id)
    .order("created_at", { ascending: false })
    .limit(12);
  const recentDirections = (recentRows ?? []).map((r) => r.direction).filter(isDesignDirection);
  const recent: RecentDesign[] = recentDirections.map((d) => ({ theme: d.theme, composition: d.composition }));
  // Visual assets used in recent designs: avoided so new posts don't repeat the same images.
  const recentAssets = new Set(recentDirections.flatMap((d) => (d.slideAssets ?? []).filter((a): a is NonNullable<typeof a> => !!a).map((a) => a.key)));
  const uploads = await generationUploads(gen);

  return { gen: gen as GenerationRow, profile, logoPng, goal: (brand?.goal as string | null) ?? null, photos, recent, recentAssets, uploads };
}

export function ownerPrefix(gen: GenerationRow) {
  return gen.user_id ? `users/${gen.user_id}` : `guests/${gen.guest_id}`;
}

/** Latest moment images may still arrive so rendering + upload finish inside the job budget. */
export function imageDeadlineFrom(startedAt: number) {
  return startedAt + config.limits.jobBudgetMs - config.limits.renderReserveMs;
}

type Ctx = Awaited<ReturnType<typeof loadContext>>;

/** What is verifiably known about the trend an idea is built on (for the fact check). */
function trendContext(idea: ContentIdea | null) {
  const t = idea?.trend;
  if (!t) return null;
  const kind = t.kind === "seasonal" ? "Seasonal moment" : t.kind === "live" ? "Trending search topic" : "News headline";
  return `${kind}: "${t.title}"${t.date ? ` (${t.date})` : ""}${t.sourceName ? `, source: ${t.sourceName}` : ""}. Nothing else is known about it.`;
}

export async function produceAndSave(opts: {
  ctx: Ctx;
  conceptId: string;
  version: number;
  direction: DesignDirection;
  proof: { notes: string[]; changed: boolean; claims: string[]; checked: boolean };
  safetyId: string;
  deadline: number;
  assets?: Promise<ResolvedAssets>;
  exclude?: Set<string>;
}) {
  const db = supabaseAdmin();
  const { ctx, conceptId, direction } = opts;
  await db
    .from("concepts")
    .update({ status: "imaging", direction, caption: direction.caption, hashtags: direction.hashtags, error: null })
    .eq("id", conceptId);
  const result = await produceDesign({
    direction,
    format: ctx.gen.format,
    profile: ctx.profile,
    logoPng: ctx.logoPng,
    photos: ctx.photos,
    uploads: ctx.uploads,
    exclude: opts.exclude,
    recent: ctx.recent,
    subject: opts.safetyId,
    userId: ctx.gen.user_id,
    refId: ctx.gen.id,
    storePrefix: `${ownerPrefix(ctx.gen)}/${ctx.gen.id}/${conceptId}`,
    version: opts.version,
    deadline: opts.deadline,
    proof: opts.proof,
    assets: opts.assets,
    onStage: async (stage) => {
      if (stage === "rendering") await db.from("concepts").update({ status: "rendering" }).eq("id", conceptId);
    },
  });
  await db
    .from("concepts")
    .update({ status: "succeeded", direction: result.direction, slides: result.files, validation: result.validation, version: opts.version, error: null })
    .eq("id", conceptId);
}

export async function runGeneration(jobId: string, generationId: string, usageId: string | null, safetyId: string) {
  const startedAt = Date.now();
  const job = new JobTracker(jobId);
  const db = supabaseAdmin();
  try {
    await job.start();
    await db.from("generations").update({ status: "running", error: null }).eq("id", generationId);
    const ctx = await loadContext(generationId);
    const { data: conceptRows } = await db.from("concepts").select("id, position").eq("generation_id", generationId).order("position");
    const concepts = conceptRows ?? [];

    await job.step("direct");
    await db.from("concepts").update({ status: "directing" }).eq("generation_id", generationId);
    const { concepts: directions } = await directDesigns({
      profile: ctx.profile,
      goal: ctx.goal,
      topic: ctx.gen.topic,
      angle: ctx.gen.idea?.angle ?? null,
      idea: ctx.gen.idea,
      format: ctx.gen.format,
      count: concepts.length,
      recent: ctx.recent,
      photos: ctx.photos,
      uploads: ctx.uploads,
      recentAssets: ctx.recentAssets,
      stockEnabled: stockEnabled(),
      user: safetyId,
    });

    // Imagery doesn't depend on proofreading: start sourcing it now, in parallel.
    const deadline = imageDeadlineFrom(startedAt);
    // One shared set: sibling concepts avoid each other's stock and photos as well as recent ones.
    const exclude = new Set(ctx.recentAssets);
    const assetJobs = concepts.map((c, i) => {
      const d = directions[i] ?? directions[0];
      const p = startAssets({ direction: d, format: ctx.gen.format, profile: ctx.profile, photos: ctx.photos, uploads: ctx.uploads, exclude, subject: safetyId, userId: ctx.gen.user_id, refId: ctx.gen.id, storePrefix: `${ownerPrefix(ctx.gen)}/${ctx.gen.id}/${c.id}`, deadline });
      p.catch(() => {}); // surfaced later by produceDesign
      return p;
    });

    await job.step("copy");
    const proofed = await proofread(directions, ctx.profile, safetyId, trendContext(ctx.gen.idea));

    await job.step("images");
    let rendering = false;
    const results = await Promise.allSettled(
      concepts.map(async (c, i) => {
        const p = proofed[i] ?? proofed[0];
        await produceAndSave({
          ctx,
          conceptId: c.id,
          version: 1,
          direction: p.direction,
          proof: { notes: p.notes, changed: p.changed, claims: p.claims, checked: p.checked },
          safetyId,
          deadline,
          assets: assetJobs[i],
        }).catch(async (err) => {
          await db.from("concepts").update({ status: "failed", error: friendlyError(err) }).eq("id", c.id);
          throw err;
        });
        if (!rendering) {
          rendering = true;
          await job.step("render");
        }
      }),
    );

    const ok = results.filter((r) => r.status === "fulfilled").length;
    if (ok === 0) {
      const reason = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
      throw reason?.reason ?? new Error("All concepts failed");
    }
    await db.from("generations").update({ status: ok === concepts.length ? "succeeded" : "partial" }).eq("id", generationId);
    await job.succeed();
  } catch (err) {
    console.error("[generate] failed", err);
    const message = friendlyError(err);
    await db.from("generations").update({ status: "failed", error: message }).eq("id", generationId);
    await db.from("concepts").update({ status: "failed", error: message }).eq("generation_id", generationId).neq("status", "succeeded");
    await releaseUsage(usageId);
    await job.fail(message);
  }
}

export async function runRegeneration(jobId: string, conceptId: string, usageId: string | null, safetyId: string) {
  const startedAt = Date.now();
  const job = new JobTracker(jobId);
  const db = supabaseAdmin();
  const { data: concept } = await db.from("concepts").select("*").eq("id", conceptId).single();
  try {
    if (!concept) throw new Error("Concept not found");
    await job.start();
    const ctx = await loadContext(concept.generation_id);
    const { data: siblings } = await db.from("concepts").select("id, direction").eq("generation_id", ctx.gen.id);
    const avoid = (siblings ?? [])
      .map((s) => s.direction as Partial<DesignDirection> | null)
      .filter((d): d is Partial<DesignDirection> => !!d?.name)
      .map((d) => ({ name: d.name!, theme: d.theme, composition: d.composition, direction: d.direction ?? "" }));

    await job.step("direct");
    await db.from("concepts").update({ status: "directing", error: null }).eq("id", conceptId);
    const { concepts: [direction] } = await directDesigns({
      profile: ctx.profile,
      goal: ctx.goal,
      topic: ctx.gen.topic,
      angle: ctx.gen.idea?.angle ?? null,
      idea: ctx.gen.idea,
      format: ctx.gen.format,
      count: 1,
      recent: ctx.recent,
      photos: ctx.photos,
      uploads: ctx.uploads,
      recentAssets: ctx.recentAssets,
      stockEnabled: stockEnabled(),
      avoid,
      user: safetyId,
    });

    const deadline = imageDeadlineFrom(startedAt);
    const siblingAssets = (siblings ?? []).flatMap((s) => ((s.direction as DesignDirection | null)?.slideAssets ?? []).filter((a): a is NonNullable<typeof a> => !!a).map((a) => a.key));
    const assets = startAssets({ direction, format: ctx.gen.format, profile: ctx.profile, photos: ctx.photos, uploads: ctx.uploads, exclude: new Set([...ctx.recentAssets, ...siblingAssets]), subject: safetyId, userId: ctx.gen.user_id, refId: ctx.gen.id, storePrefix: `${ownerPrefix(ctx.gen)}/${ctx.gen.id}/${conceptId}`, deadline });
    assets.catch(() => {}); // surfaced later by produceDesign

    await job.step("copy");
    const [p] = await proofread([direction], ctx.profile, safetyId, trendContext(ctx.gen.idea));

    await job.step("images");
    const version = ((concept.version as number) ?? 1) + 1;
    await produceAndSave({
      ctx,
      conceptId,
      version,
      direction: p.direction,
      proof: { notes: p.notes, changed: p.changed, claims: p.claims, checked: p.checked },
      safetyId,
      deadline,
      assets,
    });
    await job.step("render");
    await job.succeed();
  } catch (err) {
    console.error("[regenerate] failed", err);
    const message = friendlyError(err);
    // Keep the previous version visible if there was one.
    if (concept) {
      const hadSlides = Array.isArray(concept.slides) && concept.slides.length > 0;
      await db
        .from("concepts")
        .update(hadSlides ? { status: "succeeded", direction: concept.direction, caption: concept.caption, hashtags: concept.hashtags, error: `Regeneration failed: ${message}` } : { status: "failed", error: message })
        .eq("id", conceptId);
    }
    await releaseUsage(usageId);
    await job.fail(message);
  }
}
