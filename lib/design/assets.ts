import "server-only";
import crypto from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import { imagePart, structured, type InputPart } from "@/lib/ai/llm";
import { withBudget } from "@/lib/budget";
import { buildImagePrompt, tryGenerateImage } from "@/lib/images/service";
import type { BrandProfile, ContentFormat } from "@/lib/schemas";
import { downloadFile, uploadFile } from "@/lib/storage";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { effectiveRole, type UploadAsset } from "@/lib/uploads/types";
import { posterFrame } from "@/lib/video/motion";
import { COMPOSITION_DEFS } from "./compositions";
import type { BrandPhoto } from "./director";
import { FORMATS, type SlideImages } from "./render";
import type { AssetRef, DesignDirection, ImageDirective } from "./spec";
import { searchStock, stockEnabled } from "./stock";
import { themeById } from "./themes";
import { ABSTRACT_KINDS, type AbstractKind } from "./types";
import { deepen, renderAbstract } from "./visuals/abstract";
import { briefToPrompt, stockQueryFor } from "./visuals/brief";

export type AssetStats = {
  brand: number;
  upload: number;
  stock: number;
  video: number;
  generated: number;
  abstract: number;
  reused: number;
  none: number;
  regenerated: number;
  missing: number;
};
export type ResolvedAssets = { images: SlideImages[]; refs: (AssetRef | null)[]; stats: AssetStats; notes: string[]; credits: string[] };

export type AssetContext = {
  direction: DesignDirection;
  format: ContentFormat;
  profile: BrandProfile;
  photos: BrandPhoto[];
  uploads: UploadAsset[];
  subject: string;
  userId: string | null;
  refId: string;
  storePrefix: string;
  deadline: number;
  /** Asset keys used in this brand's recent designs (and sibling concepts): avoided for variety. */
  exclude?: Set<string>;
  /** Re-resolve only these slides; the others are reloaded from direction.slideAssets. */
  only?: number[];
  /** The user picked this exact photo/upload: use it even if it was used recently or is small. */
  honorChoice?: boolean;
};

const emptyStats = (): AssetStats => ({ brand: 0, upload: 0, stock: 0, video: 0, generated: 0, abstract: 0, reused: 0, none: 0, regenerated: 0, missing: 0 });

const fileCache = new Map<string, Promise<Buffer | null>>();
function loadStored(path: string) {
  let p = fileCache.get(path);
  if (!p) {
    p = downloadFile(path).catch(() => null);
    fileCache.set(path, p);
    setTimeout(() => fileCache.delete(path), 10 * 60_000).unref();
  }
  return p;
}

const seedOf = (s: string) => crypto.createHash("sha1").update(s).digest().readUInt32BE(0);

/** Real photos must be big and sharp enough for the frame they will fill (max 1.5x upscale). */
async function goodEnough(buf: Buffer, frame: { w: number; h: number }) {
  try {
    const img = sharp(buf);
    const [meta, stats] = await Promise.all([img.metadata(), img.stats()]);
    const scale = Math.max(frame.w / (meta.width ?? 1), frame.h / (meta.height ?? 1));
    if (scale > 1.5) return { ok: false, why: "too small for its frame" };
    if (stats.sharpness < 0.6) return { ok: false, why: "blurry" };
    return { ok: true, why: "" };
  } catch {
    return { ok: false, why: "unreadable" };
  }
}

/** Reuse an identical generated image this subject already paid for (last 30 days). */
async function reuseGenerated(subject: string, prompt: string): Promise<{ buf: Buffer; path: string } | null> {
  const built = buildImagePrompt(prompt);
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const { data } = await supabaseAdmin()
    .from("generated_images")
    .select("storage_path")
    .eq("subject", subject)
    .eq("prompt", built)
    .eq("status", "succeeded")
    .gte("created_at", since)
    .not("storage_path", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data?.storage_path) return null;
  const buf = await downloadFile(data.storage_path as string).catch(() => null);
  return buf ? { buf, path: data.storage_path as string } : null;
}

const VisionSchema = z.object({
  images: z.array(z.object({ id: z.number().int(), hasText: z.boolean(), offTopic: z.boolean(), lowQuality: z.boolean(), note: z.string() })),
});

/** One batched vision check for generated images: stray text, off-topic content, artifacts. */
async function visionCheck(items: { id: number; buf: Buffer; prompt: string }[], user?: string) {
  if (items.length === 0 || process.env.IMAGE_VISION_QA === "false") return [];
  const parts: InputPart[] = [];
  for (const it of items) {
    const small = await sharp(it.buf).resize(384, 384, { fit: "inside" }).jpeg({ quality: 70 }).toBuffer();
    parts.push({ type: "input_text", text: `Image ${it.id}. Intended: ${it.prompt.slice(0, 220)}` }, imagePart(small));
  }
  try {
    const res = await withBudget(structured({
      schema: VisionSchema,
      name: "image_qa",
      tier: "fast",
      user,
      system:
        "You are a photo editor checking AI-generated images before they go into a brand's design. For each image report: hasText (any letters, words, numbers, pseudo-text, logos or signage visible), offTopic (does not match the intended subject), lowQuality (visible artifacts, distorted hands/faces, broken objects). Be strict about text.",
      input: parts,
    }), 30_000, "image vision check");
    return res?.images ?? [];
  } catch (err) {
    console.warn("[assets] vision QA skipped", (err as Error).message);
    return [];
  }
}

function abstractPalette(p: BrandProfile) {
  return { primary: p.colors.primary, secondary: p.colors.secondary, accent: p.colors.accent, background: p.colors.background, deep: deepen(p.colors.primary, 0.6) };
}

/** Frame the hero image will fill for this direction (used for size checks and backdrops). */
export function heroFrame(direction: DesignDirection, format: ContentFormat) {
  const boxes = COMPOSITION_DEFS[direction.composition].imageBoxes(FORMATS[format], themeById(direction.theme).style, true);
  return boxes.hero ?? boxes.accent ?? { w: 1080, h: FORMATS[format].h };
}

const toImages = (direction: DesignDirection, buf: Buffer | null, ref: AssetRef | null, video: Buffer | null = null): SlideImages => {
  if (!buf) return {};
  const slot = direction.composition === "poster" ? { accent: buf } : { hero: buf };
  // Abstract backdrops are already designed in the brand palette: no treatment or grading.
  return { ...slot, preserve: !!ref?.preserve || ref?.source === "abstract", fit: ref?.fit ?? "cover", focus: ref?.focus ?? null, video };
};

/** Reload a previously resolved visual (no provider calls). */
export async function loadAssetRef(ref: AssetRef, ctx: Pick<AssetContext, "profile" | "direction" | "format">): Promise<{ buf: Buffer | null; video: Buffer | null }> {
  if (ref.source === "abstract" && ref.abstract) {
    const f = FORMATS[ctx.format];
    return { buf: await renderAbstract(ref.abstract.kind as AbstractKind, ref.abstract.seed, abstractPalette(ctx.profile), f.w, f.h), video: null };
  }
  if (!ref.path) return { buf: null, video: null };
  if (ref.source === "video") {
    const mp4 = await loadStored(ref.path);
    return { buf: mp4 ? await posterFrame(mp4).catch(() => null) : null, video: mp4 };
  }
  return { buf: await loadStored(ref.path), video: null };
}

/**
 * Resolve every slide's visual from its directive: brand photos (authorized only), user uploads,
 * stock photos/videos (Pexels, Pixabay), AI images (Cloudflare Workers AI) or procedural abstract
 * backdrops. Recently used assets are avoided, generated images are vision-checked, and every
 * result is recorded as an AssetRef so it can be re-rendered or swapped without regenerating.
 */
export async function resolveAssets(o: AssetContext): Promise<ResolvedAssets> {
  const { direction, format } = o;
  const fmt = FORMATS[format];
  const stats = emptyStats();
  const frameBox = heroFrame(direction, format);
  const theme = themeById(direction.theme);
  const exclude = o.exclude ?? new Set<string>();
  const usedHere = new Set<string>();
  const notes: string[] = [];
  const credits: string[] = [];
  const timeLeft = () => o.deadline - Date.now();
  const generatedForQa: { id: number; buf: Buffer; prompt: string }[] = [];
  const styleRef = o.uploads.filter((u) => u.role === "style" && u.analysis).map((u) => u.analysis!.styleNotes).join("; ") || null;
  const sceneSec = (j: number) => direction.timeline?.[j]?.durationSec ?? 3.5;
  const avoid = (key: string) => exclude.has(key) || usedHere.has(key);
  const claim = (ref: AssetRef) => {
    usedHere.add(ref.key);
    exclude.add(ref.key); // shared with sibling concepts when the caller passes one set
    return ref;
  };

  const generate = async (d: ImageDirective, slot: number, attempt = 0): Promise<{ buf: Buffer | null; ref: AssetRef | null; reused: boolean; prompt: string }> => {
    // Past the deadline, don't spend a provider call whose result would be thrown away.
    if (timeLeft() < 15_000) return { buf: null, ref: null, reused: false, prompt: "" };
    const base = briefToPrompt(d, { profile: o.profile, style: direction.visualStyle, composition: direction.composition, format, styleReference: styleRef, themeInstructions: theme.images[0].instructions });
    const prompt = attempt ? `${base} ABSOLUTELY NO TEXT, LETTERS, NUMBERS OR SIGNS ANYWHERE.` : base;
    if (!attempt) {
      const cached = await reuseGenerated(o.subject, prompt).catch(() => null);
      if (cached) return { buf: cached.buf, ref: { key: `gen:${cached.path}`, source: "generate", path: cached.path }, reused: true, prompt };
    }
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<null>((r) => {
      timer = setTimeout(() => r(null), Math.max(5_000, timeLeft()));
    });
    const res = await Promise.race([
      late,
      tryGenerateImage({ prompt, subject: o.subject, userId: o.userId, width: 1080, height: fmt.h, storePath: `${o.storePrefix}/raw/s${slot + 1}-${crypto.randomBytes(3).toString("hex")}`, refId: o.refId }),
    ]).finally(() => clearTimeout(timer));
    if (!res) return { buf: null, ref: null, reused: false, prompt };
    if (!res.image && res.reason) notes.push(res.reason);
    const img = res.image;
    if (!img) return { buf: null, ref: null, reused: false, prompt };
    let path = img.storagePath;
    if (!path) path = await uploadFile(`${o.storePrefix}/assets/gen-s${slot + 1}-${crypto.randomBytes(3).toString("hex")}.png`, img.data, "image/png").catch(() => null);
    return { buf: img.data, ref: { key: `gen:${path ?? crypto.randomUUID()}`, source: "generate", path }, reused: false, prompt };
  };

  const abstractFor = async (d: ImageDirective, j: number): Promise<{ buf: Buffer; ref: AssetRef }> => {
    const kind: AbstractKind = d.abstract ?? (direction.visualStyle === "festive" ? "bokeh" : ABSTRACT_KINDS[seedOf(`${direction.name}|${j}`) % 4]);
    const seed = seedOf(`${direction.name}|${direction.theme}|${j}|${kind}`);
    const buf = await renderAbstract(kind, seed, abstractPalette(o.profile), fmt.w, fmt.h);
    return { buf, ref: { key: `abstract:${kind}:${seed}`, source: "abstract", abstract: { kind, seed } } };
  };

  const fromStock = async (kind: "photo" | "video", d: ImageDirective, j: number): Promise<{ buf: Buffer | null; video: Buffer | null; ref: AssetRef | null }> => {
    const query = stockQueryFor(d);
    if (!stockEnabled() || !query) return { buf: null, video: null, ref: null };
    const s = await searchStock({ kind, query, frame: kind === "video" ? { w: fmt.w, h: fmt.h } : frameBox, exclude: new Set([...exclude, ...usedHere]), seed: seedOf(`${direction.name}|${j}`), minDurationSec: sceneSec(j) });
    if (!s) return { buf: null, video: null, ref: null };
    // Keep a copy so the design can be re-rendered or edited later (stock links expire).
    const path = await uploadFile(`${o.storePrefix}/assets/${kind}-s${j + 1}-${crypto.randomBytes(3).toString("hex")}.${kind === "video" ? "mp4" : "jpg"}`, s.data, kind === "video" ? "video/mp4" : "image/jpeg").catch(() => null);
    credits.push(s.credit);
    if (kind === "video") {
      const poster = await posterFrame(s.data).catch(() => null);
      if (!poster) return { buf: null, video: null, ref: null };
      return { buf: poster, video: s.data, ref: claim({ key: s.key, source: "video", path, url: s.url, credit: s.credit }) };
    }
    return { buf: s.data, video: null, ref: claim({ key: s.key, source: "stock", path, url: s.url, credit: s.credit }) };
  };

  type Out = { buf: Buffer | null; video: Buffer | null; ref: AssetRef | null };

  const resolveOne = async (d: ImageDirective, j: number): Promise<Out> => {
    if (d.source === "none") {
      stats.none++;
      return { buf: null, video: null, ref: null };
    }

    if (d.source === "upload") {
      const u = o.uploads.find((x) => x.index === d.upload) ?? o.uploads.find((x) => x.role !== "style");
      const buf = u ? await loadStored(u.path) : null;
      if (u && buf) {
        stats.upload++;
        const role = effectiveRole(u);
        return { buf, video: null, ref: { key: `upload:${u.id}`, source: "upload", path: u.path, preserve: true, fit: role === "subject" ? "contain" : "cover", focus: u.analysis?.focus ?? null } };
      }
      notes.push(`Slide ${j + 1}: your uploaded image couldn't be loaded; used another visual.`);
    }

    if (d.source === "brand") {
      const chosen = opts_photo(d.brandPhoto);
      if (o.honorChoice && chosen) {
        const buf = await loadStored(chosen.path);
        if (buf) {
          stats.brand++;
          const q = await goodEnough(buf, frameBox);
          if (!q.ok) notes.push(`Slide ${j + 1}: the chosen website photo is ${q.why}; it may look soft at full size.`);
          return { buf, video: null, ref: claim({ key: `brand:${chosen.path}`, source: "brand", path: chosen.path, preserve: true, fit: "cover" }) };
        }
      }
      // The chosen photo unless it was used recently, then any other fresh, large-enough photo.
      const order = [
        ...(chosen && !avoid(`brand:${chosen.path}`) ? [chosen] : []),
        ...o.photos.filter((p) => p !== chosen && !avoid(`brand:${p.path}`)),
        ...(chosen && !usedHere.has(`brand:${chosen.path}`) ? [chosen] : []),
      ];
      let why = "";
      for (const photo of order) {
        const buf = await loadStored(photo.path);
        if (!buf) continue;
        const q = await goodEnough(buf, frameBox);
        if (q.ok) {
          stats.brand++;
          if (photo !== chosen) notes.push(`Slide ${j + 1}: used a different website photo (${chosen ? (exclude.has(`brand:${chosen.path}`) ? "the chosen one was used recently" : why || "the chosen one didn't fit") : "none chosen"}).`);
          return { buf, video: null, ref: claim({ key: `brand:${photo.path}`, source: "brand", path: photo.path, preserve: true, fit: "cover" }) };
        }
        why ||= q.why;
      }
      notes.push(`Slide ${j + 1}: no fresh website photo fits this frame${why ? ` (${why})` : ""}; used another visual.`);
    }

    if (d.source === "video") {
      if (format === "reel") {
        const v = await fromStock("video", d, j);
        if (v.ref) {
          stats.video++;
          return v;
        }
      }
      // No clip: a stock photo, then an animated abstract or generated backdrop.
    }

    if (d.source === "stock" || d.source === "video" || d.source === "brand" || d.source === "upload") {
      const s = await fromStock("photo", d, j);
      if (s.buf && s.ref) {
        stats.stock++;
        return s;
      }
    }

    if (d.source === "abstract") {
      const a = await abstractFor(d, j);
      stats.abstract++;
      return { buf: a.buf, video: null, ref: claim(a.ref) };
    }

    if (d.brief || d.prompt) {
      const g = await generate(d, j);
      if (g.buf) {
        if (g.reused) stats.reused++;
        else {
          stats.generated++;
          generatedForQa.push({ id: j, buf: g.buf, prompt: g.prompt });
        }
        return { buf: g.buf, video: null, ref: g.ref ? claim(g.ref) : null };
      }
    }
    // Last resort that never fails and costs nothing: a designed abstract backdrop.
    const a = await abstractFor({ ...d, abstract: null }, j);
    stats.abstract++;
    notes.push(`Slide ${j + 1}: imagery unavailable in time; used a designed backdrop.`);
    return { buf: a.buf, video: null, ref: claim(a.ref) };
  };

  function opts_photo(idx: number | null) {
    return idx === null ? null : (o.photos.find((p) => p.index === idx) ?? null);
  }

  const prior = direction.slideAssets ?? [];
  const outs: Out[] = await Promise.all(
    direction.slideImages.map(async (d, j) => {
      if (o.only && !o.only.includes(j)) {
        const ref = prior[j] ?? null;
        if (!ref) return { buf: null, video: null, ref: null };
        const l = await loadAssetRef(ref, o);
        usedHere.add(ref.key);
        return { buf: l.buf, video: l.video, ref };
      }
      return resolveOne(d, j);
    }),
  );

  // Vision QA: regenerate only the flagged images, once, while time allows.
  if (generatedForQa.length && timeLeft() > 40_000) {
    const verdicts = await visionCheck(generatedForQa, o.subject);
    const bad = verdicts.filter((v) => v.hasText || v.lowQuality || v.offTopic);
    await Promise.all(
      bad.map(async (v) => {
        if (!generatedForQa.some((g) => g.id === v.id) || timeLeft() < 30_000) return;
        const again = await generate(direction.slideImages[v.id], v.id, 1);
        if (again.buf) {
          outs[v.id] = { buf: again.buf, video: null, ref: again.ref };
          stats.regenerated++;
          notes.push(`Slide ${v.id + 1}: image regenerated (${[v.hasText && "text in image", v.lowQuality && "quality", v.offTopic && "off-topic"].filter(Boolean).join(", ")}).`);
        }
      }),
    );
  }

  // A wanted visual that still failed: count it (abstract fallback makes this rare).
  outs.forEach((x, j) => {
    if (!x.buf && direction.slideImages[j].source !== "none") stats.missing++;
  });

  return {
    images: outs.map((x) => toImages(direction, x.buf, x.ref, x.video)),
    refs: outs.map((x) => x.ref),
    stats,
    notes,
    credits,
  };
}
