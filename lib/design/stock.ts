import "server-only";
import { safeFetch } from "@/lib/security/url";

/**
 * Stock photography and video from free providers (Pexels, Pixabay). Each provider is optional
 * (enabled by its API key). Results are filtered by size, ranked by aspect fit, and anything used
 * recently by the brand (excluded keys) is skipped so designs don't repeat.
 */
export type StockKind = "photo" | "video";
export type StockAsset = { data: Buffer; key: string; url: string; credit: string; width: number; height: number; durationSec?: number };
type Candidate = { key: string; provider: string; width: number; height: number; download: string; page: string; credit: string; durationSec?: number; bytes?: number };

const pexelsKey = () => process.env.PEXELS_API_KEY?.trim() || "";
const pixabayKey = () => process.env.PIXABAY_API_KEY?.trim() || "";

export function stockProviders() {
  return [pexelsKey() && "pexels", pixabayKey() && "pixabay"].filter(Boolean) as string[];
}
export function stockEnabled() {
  return stockProviders().length > 0;
}

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T | null> {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

async function pexels(kind: StockKind, q: string, vertical: boolean): Promise<Candidate[]> {
  const key = pexelsKey();
  if (!key) return [];
  const orientation = vertical ? "portrait" : "portrait";
  if (kind === "photo") {
    const body = await getJson<{ photos?: { id: number; width: number; height: number; url: string; photographer: string; src: { original: string } }[] }>(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(q)}&orientation=${orientation}&per_page=15&size=large`,
      { authorization: key },
    );
    return (body?.photos ?? []).map((p) => ({ key: `stock:pexels:${p.id}`, provider: "Pexels", width: p.width, height: p.height, download: `${p.src.original}?auto=compress&cs=tinysrgb&w=1600`, page: p.url, credit: `Photo by ${p.photographer} on Pexels` }));
  }
  const body = await getJson<{ videos?: { id: number; width: number; height: number; duration: number; url: string; user: { name: string }; video_files: { width: number | null; height: number | null; link: string; file_type: string }[] }[] }>(
    `https://api.pexels.com/videos/search?query=${encodeURIComponent(q)}&orientation=${orientation}&per_page=12&size=medium`,
    { authorization: key },
  );
  return (body?.videos ?? []).flatMap((v) => {
    const files = v.video_files.filter((f) => f.file_type === "video/mp4" && (f.width ?? 0) >= 540 && (f.width ?? 0) <= 1440).sort((a, b) => Math.abs((a.width ?? 0) - 1080) - Math.abs((b.width ?? 0) - 1080));
    const f = files[0];
    return f ? [{ key: `video:pexels:${v.id}`, provider: "Pexels", width: f.width ?? v.width, height: f.height ?? v.height, download: f.link, page: v.url, credit: `Video by ${v.user.name} on Pexels`, durationSec: v.duration }] : [];
  });
}

async function pixabay(kind: StockKind, q: string, vertical: boolean): Promise<Candidate[]> {
  const key = pixabayKey();
  if (!key) return [];
  if (kind === "photo") {
    const body = await getJson<{ hits?: { id: number; pageURL: string; imageWidth: number; imageHeight: number; largeImageURL: string; user: string }[] }>(
      `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&image_type=photo&orientation=${vertical ? "vertical" : "all"}&safesearch=true&per_page=20&min_width=1000`,
    );
    // largeImageURL is scaled to 1280px on the long edge.
    return (body?.hits ?? []).map((h) => {
      const s = 1280 / Math.max(h.imageWidth, h.imageHeight);
      return { key: `stock:pixabay:${h.id}`, provider: "Pixabay", width: Math.round(h.imageWidth * s), height: Math.round(h.imageHeight * s), download: h.largeImageURL, page: h.pageURL, credit: `Image by ${h.user} on Pixabay` };
    });
  }
  const body = await getJson<{ hits?: { id: number; pageURL: string; duration: number; user: string; videos: Record<string, { url: string; width: number; height: number; size: number }> }[] }>(
    `https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&safesearch=true&per_page=20`,
  );
  return (body?.hits ?? []).flatMap((h) => {
    const f = ["medium", "large", "small"].map((k) => h.videos[k]).find((x) => x?.url && x.width >= 540 && x.size < 40_000_000);
    return f ? [{ key: `video:pixabay:${h.id}`, provider: "Pixabay", width: f.width, height: f.height, download: f.url, page: h.pageURL, credit: `Video by ${h.user} on Pixabay`, durationSec: h.duration, bytes: f.size }] : [];
  });
}

/**
 * Search all enabled providers, rank by aspect fit and size, skip excluded keys, and download one
 * of the top candidates (varied by `seed`). Null when nothing suitable is found.
 */
export async function searchStock(opts: {
  kind: StockKind;
  query: string;
  frame: { w: number; h: number };
  exclude?: Set<string>;
  seed?: number;
  minDurationSec?: number;
}): Promise<StockAsset | null> {
  const q = opts.query.trim().slice(0, 80);
  if (!q || !stockEnabled()) return null;
  const vertical = opts.frame.h > opts.frame.w;
  const all = (await Promise.all([pexels(opts.kind, q, vertical), pixabay(opts.kind, q, vertical)])).flat();
  const target = opts.frame.w / opts.frame.h;
  const ranked = all
    .filter((c) => !opts.exclude?.has(c.key))
    .filter((c) => (opts.kind === "video" ? (c.durationSec ?? 0) >= (opts.minDurationSec ?? 3) && c.height >= c.width * 0.9 : Math.max(opts.frame.w / c.width, opts.frame.h / c.height) <= 1.5))
    .map((c) => ({ c, score: -Math.abs(Math.log((c.width / c.height) / target)) + Math.min(1, c.width / 1600) * 0.3 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
  if (!ranked.length) return null;
  const start = Math.abs(opts.seed ?? 0) % ranked.length;
  for (let k = 0; k < ranked.length; k++) {
    const { c } = ranked[(start + k) % ranked.length];
    try {
      const res = await safeFetch(c.download, {
        accept: opts.kind === "video" ? "video/mp4,*/*" : "image/*",
        maxBytes: opts.kind === "video" ? 45_000_000 : 15_000_000,
        timeoutMs: opts.kind === "video" ? 30_000 : 15_000,
        allowTypes: opts.kind === "video" ? /video\/|octet-stream/ : /image\//,
      });
      if (res.status >= 400) continue;
      return { data: res.body, key: c.key, url: c.page, credit: c.credit, width: c.width, height: c.height, durationSec: c.durationSec };
    } catch {
      continue;
    }
  }
  return null;
}
