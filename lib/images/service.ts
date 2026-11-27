import "server-only";
import { config } from "@/lib/config";
import { uploadFile } from "@/lib/storage";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { decodeImage } from "./decode";
import { imageProvider } from "./registry";
import { ImageGenerationError, type GeneratedImage } from "./types";

export { ImageGenerationError } from "./types";
export type { GeneratedImage } from "./types";

// ---------------------------------------------------------------------------
// Concurrency: cap simultaneous provider calls per server instance.
// ---------------------------------------------------------------------------
let active = 0;
const waiting: (() => void)[] = [];
async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= Math.max(1, config.images.concurrency)) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Rate limiting & usage (atomic, in Postgres)
// ---------------------------------------------------------------------------
const LIMIT_MESSAGES: Record<string, string> = {
  "limit:minute": "Too many images requested in the last minute. Please wait a moment.",
  "limit:day": "Daily image generation limit reached.",
  "limit:global": "Image generation capacity for today has been reached.",
};

async function reserveQuota(subject: string, userId: string | null, refId?: string | null) {
  const L = config.images.limits;
  const isGuest = subject.startsWith("guest:");
  const { data, error } = await supabaseAdmin().rpc("reserve_image_quota", {
    p_subject: subject,
    p_user_id: userId,
    p_units: 1,
    p_per_minute: L.perMinute,
    p_per_day: isGuest ? L.guestPerDay : L.userPerDay,
    p_global_per_day: L.globalPerDay,
    p_ref_id: refId ?? null,
  });
  if (error) throw new Error(`Image quota check failed: ${error.message}`);
  const result = String(data ?? "");
  if (result.startsWith("limit:")) {
    throw new ImageGenerationError("rate_limited", LIMIT_MESSAGES[result] ?? "Image limit reached.");
  }
  return result;
}

async function releaseQuota(usageId: string) {
  await supabaseAdmin().from("usage_events").delete().eq("id", usageId);
}

async function track(id: string | null, patch: Record<string, unknown>) {
  if (!id) return;
  await supabaseAdmin().from("generated_images").update(patch).eq("id", id).then(() => {}, () => {});
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export type GenerateImageOptions = {
  prompt: string;
  /** 'user:<uuid>' or 'guest:<id>' — who the image is generated for (limits + tracking). */
  subject: string;
  userId?: string | null;
  /** Target size of the final design; providers get the closest size they support. */
  width?: number;
  height?: number;
  seed?: number;
  /** Storage path without extension. When set (and IMAGE_STORE_RAW isn't false) the image is saved there. */
  storePath?: string;
  /** Links the usage record to a generation/concept. */
  refId?: string | null;
};

/**
 * Image models render "interfaces", "dashboards", "typography" or "code" as garbled pseudo-text.
 * Our renderer owns all text, so rewrite those subjects into abstract, text-free equivalents.
 */
const TEXTY_SUBJECTS: [RegExp, string][] = [
  [/\b(?:software |app |web |user |dark[- ]mode |digital )*(?:interface|ui)s?(?: mock-?ups?| elements| details?| screens?| components?)?\b/gi, "abstract layered glass panels"],
  [/\bmock-?ups?\b/gi, "abstract composition"],
  [/\bdashboards?\b/gi, "abstract geometric data shapes"],
  [/\b(?:(?:high-contrast|bold|clean|modern) )?typography\b/gi, "graphic shapes"],
  [/\b(?:lines of |clean |source )?code(?: snippets?| editors?| workflows?)?\b/gi, "flowing light patterns"],
  [/\b(?:charts?|diagrams?|graphs?)\b/gi, "abstract node-and-line forms"],
  [/\b(?:screens?|monitors?|displays?) (?:showing|displaying|with) [^,.;]+/gi, "softly glowing blank panel"],
  [/\b(?:signs?|posters?|labels?|headlines?|captions?|words?|letters?|text)\b/gi, "plain surfaces"],
];

export function sanitizeImagePrompt(prompt: string): string {
  let p = prompt;
  for (const [re, rep] of TEXTY_SUBJECTS) p = p.replace(re, rep);
  return p.replace(/\s{2,}/g, " ").trim();
}

const SUFFIX =
  "\n\nStrictly no text, letters, numbers, words, logos, watermarks or signage anywhere in the image. Any products, bottles, tubes, boxes, packaging or labels must be completely blank and unbranded. Devices and screens, if any, are turned off or show only soft abstract light. Never draw readable or pseudo text. High quality, professional, Instagram-ready.";

/** The exact prompt sent to providers: sanitised subject + strict no-text rules. */
export function buildImagePrompt(prompt: string) {
  return `${sanitizeImagePrompt(prompt).slice(0, 3500)}${SUFFIX}`;
}

/**
 * Generate one image with the configured provider. Enforces rate limits, tracks usage,
 * retries transient failures, validates the decoded image and optionally stores it.
 * Throws ImageGenerationError on failure (usage is refunded unless the prompt was filtered).
 */
export async function generateImage(opts: GenerateImageOptions): Promise<GeneratedImage> {
  const provider = imageProvider();
  provider.assertConfigured();
  const prompt = buildImagePrompt(opts.prompt);
  const size = provider.normalizeSize(opts.width ?? 1080, opts.height ?? 1350);

  const usageId = await reserveQuota(opts.subject, opts.userId ?? null, opts.refId);
  const { data: rec } = await supabaseAdmin()
    .from("generated_images")
    .insert({ subject: opts.subject, user_id: opts.userId ?? null, usage_event_id: usageId, provider: provider.name, model: provider.model, prompt, width: size.width, height: size.height })
    .select("id")
    .single();
  const recordId = (rec?.id as string | undefined) ?? null;

  const started = Date.now();
  let lastErr: ImageGenerationError | null = null;
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await sleep(800 * 2 ** (attempt - 1) + Math.random() * 400);
      try {
        const raw = await withSlot(() => provider.generate({ prompt, ...size, seed: opts.seed, user: opts.subject }));
        const img = await decodeImage(raw);

        let storagePath: string | null = null;
        if (opts.storePath && config.images.storeRaw) {
          const ext = img.mime === "image/png" ? "png" : img.mime === "image/webp" ? "webp" : "jpg";
          storagePath = await uploadFile(`${opts.storePath}.${ext}`, img.data, img.mime).catch((err) => {
            console.warn("[images] storing raw image failed", err);
            return null;
          });
        }
        const durationMs = Date.now() - started;
        await track(recordId, { status: "succeeded", bytes: img.data.length, mime: img.mime, width: img.width, height: img.height, storage_path: storagePath, duration_ms: durationMs });
        return { ...img, provider: provider.name, model: provider.model, durationMs, storagePath, recordId };
      } catch (err) {
        lastErr = err instanceof ImageGenerationError ? err : new ImageGenerationError("upstream", (err as Error).message, true);
        if (!lastErr.retryable) break;
      }
    }
    throw lastErr ?? new ImageGenerationError("upstream", "Image generation failed.");
  } catch (err) {
    const e = err instanceof ImageGenerationError ? err : new ImageGenerationError("upstream", String(err));
    await track(recordId, { status: "failed", error_code: e.code, error: e.message.slice(0, 500), duration_ms: Date.now() - started });
    // Filtered prompts still count, so they can't be retried for free indefinitely.
    if (e.code !== "content_filtered") await releaseQuota(usageId).catch(() => {});
    throw e;
  }
}

/** Like generateImage, but returns null (with a reason) instead of throwing, for graceful fallbacks. */
export async function tryGenerateImage(opts: GenerateImageOptions): Promise<{ image: GeneratedImage | null; reason: string | null }> {
  try {
    return { image: await generateImage(opts), reason: null };
  } catch (err) {
    const e = err as ImageGenerationError;
    console.warn(`[images] ${e.code ?? "error"}: ${e.message}`);
    return { image: null, reason: e.code === "rate_limited" || e.code === "quota" ? e.message : null };
  }
}
