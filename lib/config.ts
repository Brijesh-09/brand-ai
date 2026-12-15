import "server-only";
import { FEEDBACK_EMAIL } from "@/lib/client/api";

function int(name: string, fallback: number) {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

/** Server configuration. Every limit can be tuned through environment variables. */
export const config = {
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
    textModel: process.env.OPENAI_TEXT_MODEL || "gpt-5.5",
    fastModel: process.env.OPENAI_FAST_MODEL || "gpt-5.4-mini",
    imageModel: process.env.OPENAI_IMAGE_MODEL || "gpt-image-2",
    imageQuality: (process.env.OPENAI_IMAGE_QUALITY || "medium") as "low" | "medium" | "high" | "auto",
  },
  text: {
    /** gemini | openai (see lib/ai/llm.ts). */
    provider: (process.env.TEXT_GENERATION_PROVIDER || "gemini").trim().toLowerCase(),
    gemini: {
      apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY,
      model: process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash",
      fastModel: process.env.GEMINI_FAST_MODEL || process.env.GEMINI_TEXT_MODEL || "gemini-3.8-flash",
      /** Tried in order when the primary model is overloaded (503) or rate/quota limited (429). */
      fallbackModels: (process.env.GEMINI_FALLBACK_MODELS ?? "gemini-3.5-flash,gemini-3.5-flash-lite")
        .split(",")
        .map((m) => m.trim())
        .filter(Boolean),
    },
    /** Parallel text calls per server instance (free tiers allow few requests per minute). */
    concurrency: int("TEXT_CONCURRENCY", 2),
    maxRetries: int("TEXT_MAX_RETRIES", 4),
    /** Longest server-suggested rate-limit wait we will sit through before failing. */
    maxRetryWaitMs: int("TEXT_MAX_RETRY_WAIT_MS", 20_000),
    timeoutMs: int("TEXT_TIMEOUT_MS", 90_000),
    /** Proofreading is a polish step: skip it if it takes longer than this so jobs stay within limits. */
    proofreadBudgetMs: int("PROOFREAD_BUDGET_MS", 45_000),
  },
  images: {
    /** cloudflare | openai (see lib/images/registry.ts). */
    provider: (process.env.IMAGE_GENERATION_PROVIDER || "cloudflare").trim().toLowerCase(),
    cloudflare: {
      accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
      apiToken: process.env.CLOUDFLARE_API_TOKEN,
      model: process.env.CLOUDFLARE_IMAGE_MODEL || "@cf/black-forest-labs/flux-2-klein-4b",
    },
    /** Long edge in px requested from the provider (renderer upscales/crops to 1080x1350). */
    maxEdge: int("IMAGE_MAX_EDGE", 1280),
    timeoutMs: int("IMAGE_TIMEOUT_MS", 45_000),
    /** Parallel provider calls per server instance. */
    concurrency: int("IMAGE_CONCURRENCY", 6),
    /** Keep a copy of every raw generated image in Supabase Storage. */
    storeRaw: process.env.IMAGE_STORE_RAW !== "false",
    limits: {
      perMinute: int("IMAGE_LIMIT_PER_MINUTE", 12),
      userPerDay: int("IMAGE_LIMIT_PER_USER_PER_DAY", 60),
      guestPerDay: int("IMAGE_LIMIT_PER_GUEST_PER_DAY", 4),
      /** Whole-app daily cap (protects the free Workers AI allocation). 0 = unlimited. */
      globalPerDay: int("IMAGE_LIMIT_GLOBAL_PER_DAY", 60),
    },
  },
  firecrawl: {
    apiKey: process.env.FIRECRAWL_API_KEY,
    baseUrl: process.env.FIRECRAWL_BASE_URL || "https://api.firecrawl.dev",
  },
  supabase: {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    secretKey: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
    bucket: process.env.SUPABASE_STORAGE_BUCKET || "creatives",
  },
  security: {
    guestSecret: process.env.GUEST_TOKEN_SECRET,
  },
  admin: {
    /** Accounts that can open /stats; their own activity is left out of the numbers. */
    emails: (process.env.ADMIN_EMAILS || FEEDBACK_EMAIL)
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  },
  tracking: {
    /** Development usually shares the live database, so only production records funnel events by default. */
    enabled: process.env.TRACK_EVENTS ? process.env.TRACK_EVENTS === "true" : process.env.NODE_ENV === "production",
  },
  limits: {
    /** Total single posts a guest can generate (lifetime of the guest id). */
    guestPosts: int("GUEST_POST_LIMIT", 2),
    /** Concepts produced per guest request (each counts as one post). */
    guestConceptsPerRequest: int("GUEST_CONCEPTS_PER_REQUEST", 1),
    /** Posts all guests on one IP may generate per day (stops cookie-clearing abuse). */
    guestPostsPerIpPerDay: int("GUEST_IP_POST_LIMIT_PER_DAY", 4),
    /** Website scans per guest IP per day. */
    guestScansPerIpPerDay: int("GUEST_IP_SCAN_LIMIT_PER_DAY", 6),
    /** Generation requests (3 concepts each) per user per 30 days. */
    userGenerationsPerMonth: int("USER_GENERATION_LIMIT_PER_MONTH", 40),
    /** Individual concept regenerations per user per 30 days. */
    userRegenerationsPerMonth: int("USER_REGENERATION_LIMIT_PER_MONTH", 60),
    /** Website scans per user per day. */
    userScansPerDay: int("USER_SCAN_LIMIT_PER_DAY", 10),
    /** Idea refreshes per subject per day. */
    ideasPerDay: int("IDEAS_LIMIT_PER_DAY", 20),
    /** Image uploads per day. */
    guestUploadsPerDay: int("GUEST_UPLOAD_LIMIT_PER_DAY", 6),
    userUploadsPerDay: int("USER_UPLOAD_LIMIT_PER_DAY", 60),
    /** Background/visual swaps per user per day. */
    userVisualSwapsPerDay: int("USER_VISUAL_SWAP_LIMIT_PER_DAY", 40),
    /** Max upload size in bytes. */
    uploadMaxBytes: int("UPLOAD_MAX_BYTES", 12_000_000),
    /** Longest an upload waits for Gemini's image analysis (it continues without one). */
    uploadAnalysisBudgetMs: int("UPLOAD_ANALYSIS_BUDGET_MS", 20_000),
    conceptsPerRequest: 3,
    carouselSlides: 5,
    carouselImagesPerConcept: int("CAROUSEL_IMAGES_PER_CONCEPT", 2),
    /** Wall-clock budget for one generation job; keep below the function limit (maxDuration 300s). */
    jobBudgetMs: int("JOB_BUDGET_MS", 270_000),
    /** Time reserved at the end of a job for rendering, encoding and uploads. */
    renderReserveMs: int("RENDER_RESERVE_MS", 45_000),
  },
  trends: {
    /** Free live sources to ingest: google-trends (trending searches), google-news (industry headlines). Empty disables live data. */
    sources: (process.env.TREND_SOURCES ?? "google-trends,google-news")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    /** Extra public RSS feeds as JSON: [{"name","url","region","categories"}]. */
    rssFeeds: process.env.TREND_RSS_FEEDS || "",
    /** How long personalised trend picks are reused before being recomputed. */
    picksTtlMs: int("TREND_PICKS_TTL_MS", 24 * 3_600_000),
    /** Bearer secret for the scheduled refresh endpoint (/api/cron/trends). */
    cronSecret: process.env.CRON_SECRET,
  },
  crawl: {
    maxPages: int("CRAWL_MAX_PAGES", 6),
    timeoutMs: int("CRAWL_TIMEOUT_MS", 12000),
    maxBytes: int("CRAWL_MAX_BYTES", 3_000_000),
  },
} as const;

export const POST_WIDTH = 1080;
export const POST_HEIGHT = 1350;

export function missingEnv(): string[] {
  const missing: string[] = [];
  if (!config.supabase.url) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!config.supabase.publishableKey) missing.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  if (!config.supabase.secretKey) missing.push("SUPABASE_SECRET_KEY");
  if (config.text.provider === "gemini" && !config.text.gemini.apiKey) missing.push("GEMINI_API_KEY");
  const usesOpenAI = config.text.provider === "openai" || config.images.provider === "openai";
  if (usesOpenAI && !config.openai.apiKey) missing.push("OPENAI_API_KEY");
  if (config.images.provider === "cloudflare") {
    if (!config.images.cloudflare.accountId) missing.push("CLOUDFLARE_ACCOUNT_ID");
    if (!config.images.cloudflare.apiToken) missing.push("CLOUDFLARE_API_TOKEN");
  }
  if (!config.security.guestSecret) missing.push("GUEST_TOKEN_SECRET");
  return missing;
}
