import "server-only";
import { z } from "zod";
import { resolveAssets } from "@/lib/design/assets";
import { isDesignDirection, type DesignDirection, type ImageDirective } from "@/lib/design/spec";
import { ABSTRACT_KINDS } from "@/lib/design/types";
import { friendlyError, JobTracker } from "@/lib/jobs";
import type { ValidationReport } from "@/lib/schemas";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { releaseUsage } from "@/lib/usage";
import { imageDeadlineFrom, loadContext, ownerPrefix, produceAndSave } from "./generate";

export const VISUAL_STEPS = [
  { key: "images", label: "Sourcing your new visual" },
  { key: "render", label: "Re-rendering with your text and layout" },
];

/** What the user asked for when swapping a visual. */
export const VisualSwapSchema = z.object({
  /** Slides to change (0-based); omitted = every slide that has a visual. */
  slides: z.array(z.number().int().min(0).max(9)).max(10).optional(),
  source: z.enum(["generate", "stock", "brand", "upload", "abstract"]),
  /** generate: optional direction for the new image. */
  prompt: z.string().trim().max(400).optional(),
  /** stock: optional search query. */
  query: z.string().trim().max(80).optional(),
  /** brand: index into the brand's website photos. */
  brandPhoto: z.number().int().min(0).max(20).optional(),
  /** upload: one of the viewer's uploads. */
  uploadId: z.string().uuid().optional(),
  abstract: z.enum(ABSTRACT_KINDS).optional(),
});
export type VisualSwap = z.infer<typeof VisualSwapSchema>;

/**
 * Replace only the visuals of a concept: copy, layout, theme and brand styling are kept; the
 * other slides reuse their stored assets (no new provider calls); then the design is re-rendered
 * and re-checked. On failure the previous version stays.
 */
export async function runVisualSwap(jobId: string, conceptId: string, usageId: string | null, swap: VisualSwap, safetyId: string) {
  const startedAt = Date.now();
  const job = new JobTracker(jobId);
  const db = supabaseAdmin();
  const { data: concept } = await db.from("concepts").select("*").eq("id", conceptId).single();
  try {
    if (!concept || !isDesignDirection(concept.direction)) throw new Error("This design can't be edited. Regenerate it first.");
    await job.start();
    await job.step("images");
    const ctx = await loadContext(concept.generation_id);
    const prev = concept.direction as DesignDirection;
    const targets = (swap.slides?.length ? swap.slides : prev.slideImages.map((_, i) => i)).filter((i) => i < prev.slideImages.length && (swap.slides?.length || prev.slideImages[i].source !== "none" || i === 0));

    // The chosen upload joins this concept's uploads (owner-checked).
    let uploads = ctx.uploads;
    if (swap.source === "upload") {
      if (!swap.uploadId) throw new Error("Choose an image to use.");
      const { data: up } = await db.from("uploads").select("*").eq("id", swap.uploadId).maybeSingle();
      const mine = up && (ctx.gen.user_id ? up.user_id === ctx.gen.user_id : up.guest_id === ctx.gen.guest_id);
      if (!mine) throw new Error("We couldn't find that image.");
      if (!uploads.some((u) => u.id === up.id)) uploads = [...uploads, { index: uploads.length, id: up.id, path: up.path, width: up.width, height: up.height, role: "auto", analysis: up.analysis }];
    }
    const uploadIndex = uploads.find((u) => u.id === swap.uploadId)?.index ?? null;
    let brandIndex: number | null = null;
    if (swap.source === "brand") {
      const { data: b } = await db.from("brands").select("assets").eq("id", ctx.gen.brand_id).single();
      const path = (b?.assets as { photos?: { path: string }[] } | null)?.photos?.[swap.brandPhoto ?? -1]?.path;
      brandIndex = ctx.photos.find((p) => p.path === path)?.index ?? null;
      if (brandIndex === null) throw new Error("That website photo isn't available. Turn on 'Use photos from my website' in your brand kit.");
    }

    // A natural-language variation so the new image differs (and isn't served from the reuse cache).
    const VARIATIONS = ["Seen from a different angle", "With a closer, more intimate framing", "With a wider, more spacious framing", "In different light, at another time of day", "With a fresh arrangement of the scene"];
    const variation = `${VARIATIONS[((concept.version as number) ?? 1) % VARIATIONS.length]}.`;
    const slideImages: ImageDirective[] = prev.slideImages.map((d, i) => {
      if (!targets.includes(i)) return d;
      const base: ImageDirective = { ...d, upload: d.upload ?? null, abstract: d.abstract ?? null, brief: d.brief ?? null };
      switch (swap.source) {
        case "generate":
          return swap.prompt
            ? { ...base, source: "generate", prompt: `${swap.prompt}. ${base.brief?.lighting ? `Lighting: ${base.brief.lighting}. ` : ""}${variation}`, brief: null }
            : base.brief
              ? { ...base, source: "generate", brief: { ...base.brief, composition: `${base.brief.composition}. ${variation}` } }
              : { ...base, source: "generate", prompt: `${base.prompt ?? prev.slides[i]?.headline ?? ""} ${variation}` };
        case "stock":
          return { ...base, source: "stock", stockQuery: swap.query || base.stockQuery || null };
        case "brand":
          return { ...base, source: "brand", brandPhoto: brandIndex };
        case "upload":
          return { ...base, source: "upload", upload: uploadIndex };
        case "abstract":
          return { ...base, source: "abstract", abstract: swap.abstract ?? null };
      }
    });
    // Abstract backdrops are seeded by concept name: vary the seed so "another one" differs.
    const direction: DesignDirection = { ...prev, slideImages, name: prev.name, slides: prev.slides.map((s, i) => (targets.includes(i) ? { ...s, useImage: true } : s)) };
    const exclude = new Set([...ctx.recentAssets, ...((prev.slideAssets ?? []).filter((a, i) => a && targets.includes(i)).map((a) => a!.key))]);
    const version = ((concept.version as number) ?? 1) + 1;
    const storePrefix = `${ownerPrefix(ctx.gen)}/${ctx.gen.id}/${conceptId}`;
    const deadline = imageDeadlineFrom(startedAt);
    const assets = resolveAssets({
      direction: swap.source === "abstract" ? { ...direction, name: `${prev.name} ${version}` } : direction,
      format: ctx.gen.format,
      profile: ctx.profile,
      photos: ctx.photos,
      uploads,
      exclude,
      only: targets,
      honorChoice: swap.source === "brand" || swap.source === "upload",
      subject: safetyId,
      userId: ctx.gen.user_id,
      refId: ctx.gen.id,
      storePrefix,
      deadline,
    });
    const v = concept.validation as ValidationReport | null;
    await job.step("render");
    await produceAndSave({
      ctx: { ...ctx, uploads },
      conceptId,
      version,
      direction,
      proof: { notes: v?.proofread.notes ?? [], changed: v?.proofread.changed ?? false, claims: v?.claims?.fixed ?? [], checked: v?.claims?.checked ?? false },
      safetyId,
      deadline,
      assets,
    });
    await job.succeed();
  } catch (err) {
    console.error("[visual] failed", err);
    const message = friendlyError(err);
    if (concept) {
      const hadSlides = Array.isArray(concept.slides) && concept.slides.length > 0;
      await db
        .from("concepts")
        .update(hadSlides ? { status: "succeeded", direction: concept.direction, error: `Visual change failed: ${message}` } : { status: "failed", error: message })
        .eq("id", conceptId);
    }
    await releaseUsage(usageId);
    await job.fail(message);
  }
}
