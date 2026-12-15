import "server-only";
import { HttpError } from "@/lib/errors";
import { FORMATS, type BrandProfile, type ConceptDirection, type ConceptView, type ContentIdea, type GenerationView, type JobStep, type SlideFile, type ValidationReport } from "@/lib/schemas";
import type { Viewer } from "@/lib/security/identity";
import { signedUrls } from "@/lib/storage";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { STALE_JOB_MS } from "@/lib/jobs";
import { goalById } from "@/lib/goals";

type Owned = { user_id: string | null; guest_id: string | null };

export function owns(row: Owned | null | undefined, viewer: Viewer) {
  if (!row) return false;
  return viewer.kind === "user" ? row.user_id === viewer.userId : row.guest_id === viewer.guestId;
}

export function assertOwns<T extends Owned>(row: T | null | undefined, viewer: Viewer, what = "item"): T {
  if (!row || !owns(row, viewer)) throw new HttpError(404, `We couldn't find that ${what}.`);
  return row;
}

export type BrandView = {
  id: string;
  status: "scanning" | "ready" | "failed";
  approved: boolean;
  goal: string | null;
  source: "scan" | "manual";
  websiteUrl: string | null;
  profile: BrandProfile | null;
  ideas: ContentIdea[];
  logoSignedUrl: string | null;
  assets: { colorCandidates?: string[]; logoColors?: string[]; fontsDetected?: string[]; pages?: string[] } | null;
  /** The brand's own website photos and whether the user allowed reusing them. */
  photos: { url: string | null; description: string }[];
  photosAuthorized: boolean;
  updatedAt: string;
};

/** Ideas saved before reels were removed may still suggest one: offer a single post instead. */
export function withSupportedFormat(idea: ContentIdea): ContentIdea {
  return (FORMATS as readonly string[]).includes(idea.suggestedFormat) ? idea : { ...idea, suggestedFormat: "single" };
}

export async function currentBrandRow(viewer: Viewer) {
  const col = viewer.kind === "user" ? "user_id" : "guest_id";
  const val = viewer.kind === "user" ? viewer.userId : viewer.guestId;
  const { data } = await supabaseAdmin()
    .from("brands")
    .select("*")
    .eq(col, val)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

export async function brandView(row: Record<string, unknown> | null): Promise<BrandView | null> {
  if (!row) return null;
  const profile = (row.profile as BrandProfile | null) ?? null;
  const rawAssets = (row.assets as { photos?: { path: string; description: string }[]; photosAuthorized?: boolean } | null) ?? null;
  const photoPaths = (rawAssets?.photos ?? []).map((p) => p.path);
  const urls = (await signedUrls([...(profile?.logoUrl ? [profile.logoUrl] : []), ...photoPaths]).catch(() => ({}))) as Record<string, string>;
  const logoSignedUrl = profile?.logoUrl ? (urls[profile.logoUrl] ?? null) : null;
  return {
    id: row.id as string,
    status: row.status as BrandView["status"],
    approved: !!row.approved,
    goal: (row.goal as string | null) ?? null,
    source: row.source as BrandView["source"],
    websiteUrl: (row.website_url as string) ?? null,
    profile,
    ideas: ((row.ideas as ContentIdea[]) ?? []).map(withSupportedFormat),
    logoSignedUrl,
    assets: (row.assets as BrandView["assets"]) ?? null,
    photos: (rawAssets?.photos ?? []).map((p) => ({ url: urls[p.path] ?? null, description: p.description })),
    photosAuthorized: !!rawAssets?.photosAuthorized,
    updatedAt: row.updated_at as string,
  };
}

function strategyView(idea: ContentIdea | null): GenerationView["strategy"] {
  if (!idea?.patternName && !idea?.objective && !idea?.trend) return null;
  return {
    pattern: idea.patternName ?? null,
    objective: idea.objective ?? null,
    goal: idea.goal ? goalById(idea.goal).label : null,
    trend: idea.trend ? { title: idea.trend.title, kind: idea.trend.kind, sourceUrl: idea.trend.sourceUrl } : null,
  };
}

export async function generationView(id: string, viewer: Viewer): Promise<GenerationView & { job: JobView | null }> {
  const db = supabaseAdmin();
  const { data: gen } = await db.from("generations").select("*, brands(profile)").eq("id", id).maybeSingle();
  assertOwns(gen, viewer, "generation");
  if (!(FORMATS as readonly string[]).includes(gen!.format)) throw new HttpError(404, "We couldn't find that generation.");
  const { data: concepts } = await db.from("concepts").select("*").eq("generation_id", id).order("position");
  const paths = (concepts ?? []).flatMap((c) => ((c.slides as SlideFile[]) ?? []).map((s) => s.path));
  const urls = await signedUrls(paths).catch(() => ({}) as Record<string, string>);
  const { data: job } = await db.from("jobs").select("*").eq("generation_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();

  return {
    id: gen!.id,
    format: gen!.format,
    topic: gen!.topic,
    status: gen!.status,
    error: gen!.error,
    createdAt: gen!.created_at,
    brandName: (gen!.brands as { profile?: BrandProfile } | null)?.profile?.businessName ?? null,
    strategy: strategyView(gen!.idea as ContentIdea | null),
    concepts: (concepts ?? []).map((c) => conceptView(c, urls)),
    job: job ? await jobView(job) : null,
  };
}

export function conceptView(c: Record<string, unknown>, urls: Record<string, string>): ConceptView {
  const d = c.direction as ConceptDirection | null;
  return {
    id: c.id as string,
    position: c.position as number,
    status: c.status as ConceptView["status"],
    name: d?.name ?? null,
    direction: d?.direction ?? null,
    layout: d?.layout ?? null,
    design: (c.validation as ValidationReport | null)?.theme ? `${(c.validation as ValidationReport).theme!.name} · ${(c.validation as ValidationReport).theme!.composition}` : null,
    caption: (c.caption as string) ?? null,
    hashtags: (c.hashtags as string[]) ?? [],
    slides: ((c.slides as SlideFile[]) ?? []).map((s) => ({ ...s, url: urls[s.path] })),
    validation: (c.validation as ValidationReport) ?? null,
    error: (c.error as string) ?? null,
    version: (c.version as number) ?? 1,
    shareId: (c.share_id as string | null) ?? null,
    // Visual editing needs the design engine's stored image plan.
    editable: (d as { engine?: string } | null)?.engine === "design-v1",
    sceneCount: ((d as { slideImages?: unknown[] } | null)?.slideImages ?? []).length || null,
  };
}

export type JobView = { id: string; kind: string; status: "queued" | "running" | "succeeded" | "failed"; steps: JobStep[]; error: string | null; brandId: string | null; generationId: string | null };

/** Returns the job, failing it if it has been stuck (e.g. the server restarted mid-run). */
export async function jobView(job: Record<string, unknown>): Promise<JobView> {
  let status = job.status as JobView["status"];
  let error = (job.error as string) ?? null;
  const age = Date.now() - new Date(job.updated_at as string).getTime();
  if ((status === "running" || status === "queued") && age > STALE_JOB_MS) {
    status = "failed";
    error = "This task took too long and was stopped. Please try again.";
    await supabaseAdmin().from("jobs").update({ status, error }).eq("id", job.id as string);
    if (job.generation_id) {
      await supabaseAdmin().from("generations").update({ status: "failed", error }).eq("id", job.generation_id as string).in("status", ["queued", "running"]);
      await supabaseAdmin().from("concepts").update({ status: "failed", error }).eq("generation_id", job.generation_id as string).not("status", "in", "(succeeded,failed)");
    }
    if (job.kind === "scan" && job.brand_id) {
      await supabaseAdmin().from("brands").update({ status: "failed" }).eq("id", job.brand_id as string).eq("status", "scanning");
    }
  }
  return {
    id: job.id as string,
    kind: job.kind as string,
    status,
    steps: (job.steps as JobStep[]) ?? [],
    error,
    brandId: (job.brand_id as string) ?? null,
    generationId: (job.generation_id as string) ?? null,
  };
}
