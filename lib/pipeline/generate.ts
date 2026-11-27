import "server-only";
import { createDirections, proofread } from "@/lib/ai/concepts";
import { tryGenerateImage } from "@/lib/images/service";
import { friendlyError, JobTracker } from "@/lib/jobs";
import { renderConcept } from "@/lib/render/render";
import type { BrandProfile, ConceptDirection, LayoutFamily } from "@/lib/schemas";
import { downloadFile, uploadPng } from "@/lib/storage";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { releaseUsage } from "@/lib/usage";

export const GENERATE_STEPS = [
  { key: "direct", label: "Crafting distinct creative directions" },
  { key: "copy", label: "Writing and proofreading on-brand copy" },
  { key: "images", label: "Generating imagery for your brand" },
  { key: "render", label: "Rendering and validating your designs" },
];

export const REGENERATE_STEPS = [
  { key: "direct", label: "Exploring a fresh creative direction" },
  { key: "copy", label: "Writing and proofreading copy" },
  { key: "images", label: "Generating new imagery" },
  { key: "render", label: "Rendering and validating" },
];

type GenerationRow = {
  id: string;
  user_id: string | null;
  guest_id: string | null;
  brand_id: string;
  format: "single" | "carousel";
  topic: string;
  idea: { angle?: string } | null;
};

async function loadContext(generationId: string) {
  const db = supabaseAdmin();
  const { data: gen, error } = await db.from("generations").select("*").eq("id", generationId).single();
  if (error || !gen) throw new Error("Generation not found");
  const { data: brand } = await db.from("brands").select("profile, goal").eq("id", gen.brand_id).single();
  const profile = brand?.profile as BrandProfile | null;
  if (!profile) throw new Error("Brand profile missing");
  let logoPng: Buffer | null = null;
  if (profile.logoUrl) logoPng = await downloadFile(profile.logoUrl).catch(() => null);
  return { gen: gen as GenerationRow, profile, logoPng, goal: (brand?.goal as string | null) ?? null };
}

function ownerPrefix(gen: GenerationRow) {
  return gen.user_id ? `users/${gen.user_id}` : `guests/${gen.guest_id}`;
}

/** Images → render → upload for one concept. */
async function produceConcept(opts: {
  conceptId: string;
  version: number;
  gen: GenerationRow;
  profile: BrandProfile;
  logoPng: Buffer | null;
  direction: ConceptDirection;
  proofNotes: string[];
  proofChanged: boolean;
  safetyId: string;
}) {
  const db = supabaseAdmin();
  const { conceptId, direction } = opts;
  await db
    .from("concepts")
    .update({ status: "imaging", direction, caption: direction.caption, hashtags: direction.hashtags, error: null })
    .eq("id", conceptId);

  const prefix = `${ownerPrefix(opts.gen)}/${opts.gen.id}/${conceptId}`;
  const results = await Promise.all(
    direction.imagePrompts.map((prompt, i) =>
      tryGenerateImage({
        prompt,
        subject: opts.safetyId,
        userId: opts.gen.user_id,
        width: 1080,
        height: 1350,
        storePath: `${prefix}/raw/v${opts.version}-image-${i + 1}`,
        refId: opts.gen.id,
      }),
    ),
  );
  const images = results.map((r) => r.image?.data ?? null);
  const imageWarnings = Array.from(new Set(results.map((r) => r.reason).filter((r): r is string => !!r)));

  await db.from("concepts").update({ status: "rendering" }).eq("id", conceptId);
  const { slides, validation } = await renderConcept({
    profile: opts.profile,
    direction,
    images,
    logoPng: opts.logoPng,
    proofNotes: opts.proofNotes,
    proofChanged: opts.proofChanged,
    imageWarnings,
  });

  const files = await Promise.all(
    slides.map(async (png, i) => ({ path: await uploadPng(`${prefix}/v${opts.version}-${i + 1}.png`, png), width: 1080, height: 1350 })),
  );
  await db
    .from("concepts")
    .update({ status: "succeeded", slides: files, validation, version: opts.version, error: null })
    .eq("id", conceptId);
}

export async function runGeneration(jobId: string, generationId: string, usageId: string | null, safetyId: string) {
  const job = new JobTracker(jobId);
  const db = supabaseAdmin();
  try {
    await job.start();
    await db.from("generations").update({ status: "running", error: null }).eq("id", generationId);
    const { gen, profile, logoPng, goal } = await loadContext(generationId);
    const { data: conceptRows } = await db.from("concepts").select("id, position").eq("generation_id", generationId).order("position");
    const concepts = conceptRows ?? [];

    await job.step("direct");
    await db.from("concepts").update({ status: "directing" }).eq("generation_id", generationId);
    const directions = await createDirections({
      profile,
      topic: gen.topic,
      angle: gen.idea?.angle ?? null,
      format: gen.format,
      count: concepts.length,
      goal,
      user: safetyId,
    });

    await job.step("copy");
    const proofed = await proofread(directions, profile, safetyId);

    await job.step("images");
    let rendering = false;
    const results = await Promise.allSettled(
      concepts.map(async (c, i) => {
        const p = proofed[i] ?? proofed[0];
        await produceConcept({
          conceptId: c.id,
          version: 1,
          gen,
          profile,
          logoPng,
          direction: p.direction,
          proofNotes: p.notes,
          proofChanged: p.changed,
          safetyId,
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
  const job = new JobTracker(jobId);
  const db = supabaseAdmin();
  const { data: concept } = await db.from("concepts").select("*").eq("id", conceptId).single();
  try {
    if (!concept) throw new Error("Concept not found");
    await job.start();
    const { gen, profile, logoPng, goal } = await loadContext(concept.generation_id);
    const { data: siblings } = await db.from("concepts").select("id, direction").eq("generation_id", gen.id);
    const avoid = (siblings ?? [])
      .map((s) => s.direction as ConceptDirection | null)
      .filter((d): d is ConceptDirection => !!d)
      .map((d) => ({ name: d.name, layout: d.layout as LayoutFamily, direction: d.direction }));

    await job.step("direct");
    await db.from("concepts").update({ status: "directing", error: null }).eq("id", conceptId);
    const [direction] = await createDirections({ profile, topic: gen.topic, angle: gen.idea?.angle ?? null, format: gen.format, count: 1, avoid, goal, user: safetyId });

    await job.step("copy");
    const [p] = await proofread([direction], profile, safetyId);

    await job.step("images");
    const version = ((concept.version as number) ?? 1) + 1;
    const progress = produceConcept({ conceptId, version, gen, profile, logoPng, direction: p.direction, proofNotes: p.notes, proofChanged: p.changed, safetyId });
    await progress;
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
