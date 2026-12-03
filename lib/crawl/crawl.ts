import "server-only";
import sharp from "sharp";
import { config } from "@/lib/config";
import { safeFetch, UnsafeUrlError, assertPublicUrl } from "@/lib/security/url";
import { extractSpaContent } from "./spa";
import { analyzeCss, extractPage, pickRelevantLinks, saturation, type ColorCandidate, type PageExtract } from "./extract";

export class CrawlError extends Error {
  status = 422;
}

export type CrawledPage = Pick<PageExtract, "url" | "title" | "description" | "headings"> & { text: string };

export type CrawlResult = {
  inputUrl: string;
  finalUrl: string;
  siteName: string | null;
  pages: CrawledPage[];
  colorCandidates: ColorCandidate[];
  logoColors: string[];
  fontCandidates: { family: string; weight: number }[];
  googleFonts: string[];
  logo: { png: Buffer; width: number; height: number; source: string } | null;
  /** Website photos: a small JPEG for analysis plus a high-resolution copy that may be reused in designs. */
  images: { jpeg: Buffer; full: Buffer; width: number; height: number; source: string; alt: string }[];
  usedFirecrawl: boolean;
};

type Fetched = { url: string; html: string; markdown?: string };

async function firecrawlScrape(url: string): Promise<Fetched | null> {
  const { apiKey, baseUrl } = config.firecrawl;
  if (!apiKey) return null;
  try {
    const res = await fetch(`${baseUrl}/v2/scrape`, {
      method: "POST",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ url, formats: ["markdown", "rawHtml"], onlyMainContent: false, timeout: 30000 }),
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) {
      console.warn("[crawl] firecrawl failed", res.status, url);
      return null;
    }
    const body = (await res.json()) as {
      success?: boolean;
      data?: { markdown?: string; rawHtml?: string; html?: string; metadata?: { sourceURL?: string; url?: string } };
    };
    const html = body.data?.rawHtml ?? body.data?.html;
    if (!body.success || !html) return null;
    const finalUrl = body.data?.metadata?.url ?? body.data?.metadata?.sourceURL ?? url;
    // Firecrawl fetched the page on its own infrastructure; still make sure we only keep public URLs.
    try {
      assertPublicUrl(new URL(finalUrl));
    } catch {
      return null;
    }
    return { url: finalUrl, html, markdown: body.data?.markdown };
  } catch (err) {
    console.warn("[crawl] firecrawl error", err);
    return null;
  }
}

async function directFetch(url: string): Promise<Fetched> {
  const res = await safeFetch(url, { allowTypes: /text\/html|application\/xhtml|text\/plain|^$/, maxBytes: 6_000_000, truncate: true });
  if (res.status >= 400) throw new CrawlError(`The website responded with an error (${res.status}).`);
  return { url: res.url, html: res.body.toString("utf8") };
}

async function fetchPage(url: string, preferFirecrawl: boolean): Promise<Fetched & { viaFirecrawl: boolean }> {
  if (preferFirecrawl) {
    const fc = await firecrawlScrape(url);
    if (fc) return { ...fc, viaFirecrawl: true };
  }
  return { ...(await directFetch(url)), viaFirecrawl: false };
}

function markdownToText(md: string) {
  return md
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`|]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, 9000);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    }),
  );
  return out;
}

async function loadImage(src: string, maxBytes = 4_000_000) {
  const res = await safeFetch(src, { accept: "image/*,*/*;q=0.5", maxBytes, timeoutMs: 10000, allowTypes: /image\/|octet-stream|^$/ });
  if (res.status >= 400) throw new Error(`image ${res.status}`);
  return res;
}

async function rasterizeLogo(buf: Buffer, isSvg: boolean) {
  let img = sharp(buf, { density: isSvg ? 384 : 72, limitInputPixels: 40_000_000 });
  const meta = await img.metadata();
  if (!meta.width || !meta.height) throw new Error("invalid image");
  img = img.trim({ threshold: 2 }).resize({ width: 800, height: 400, fit: "inside", withoutEnlargement: !isSvg });
  const { data, info } = await img.png().toBuffer({ resolveWithObject: true });
  if (info.width < 24 || info.height < 12) throw new Error("logo too small");
  // Logos are flat graphics; reject photo-like images (high entropy and no transparency).
  if (!isSvg) {
    const stats = await sharp(data).stats();
    const hasTransparency = !stats.isOpaque;
    if (!hasTransparency && stats.entropy > 6.5) throw new Error("looks like a photo");
  }
  return { png: data, width: info.width, height: info.height };
}

/** Dominant non-neutral colors in an image. */
async function dominantColors(png: Buffer, count = 3): Promise<string[]> {
  const { data, info } = await sharp(png).resize(48, 48, { fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const buckets = new Map<string, number>();
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, g, b, a] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (a < 200) continue;
    const q = (v: number) => Math.min(255, Math.round(v / 24) * 24);
    const hex = `#${[q(r), q(g), q(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    const { s, l } = saturation(hex);
    if (l > 0.94 || l < 0.06 || s < 0.12) continue;
    buckets.set(hex, (buckets.get(hex) ?? 0) + 1);
  }
  return Array.from(buckets.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([h]) => h);
}

export async function crawlWebsite(input: URL, onProgress?: (stage: "pages" | "assets") => Promise<void> | void): Promise<CrawlResult> {
  const usingFirecrawl = !!config.firecrawl.apiKey;

  let home: Fetched & { viaFirecrawl: boolean };
  try {
    home = await fetchPage(input.toString(), usingFirecrawl);
  } catch (err) {
    if (err instanceof UnsafeUrlError || err instanceof CrawlError) throw err;
    const msg = (err as Error)?.message ?? "";
    if (/ENOTFOUND|EAI_AGAIN/.test(msg + String((err as { cause?: unknown })?.cause))) {
      throw new CrawlError("We couldn't find that website. Check the address and try again.");
    }
    throw new CrawlError("We couldn't reach that website. It may be down or blocking automated visits.");
  }

  const homeExtract = extractPage(home.html, home.url);
  const finalOrigin = new URL(home.url).origin;
  const pageExtracts: { extract: PageExtract; markdown?: string }[] = [{ extract: homeExtract, markdown: home.markdown }];

  const candidates = pickRelevantLinks(homeExtract.links, home.url, Math.max(0, config.crawl.maxPages - 1));
  await onProgress?.("pages");
  const subpages = await mapLimit(candidates, 3, async (u) => {
    try {
      const p = await fetchPage(u, home.viaFirecrawl);
      return { extract: extractPage(p.html, p.url), markdown: p.markdown };
    } catch {
      return null;
    }
  });
  for (const p of subpages) if (p) pageExtracts.push(p);

  let totalText = pageExtracts.reduce((n, p) => n + p.extract.text.length + (p.markdown?.length ?? 0), 0);

  // Client-rendered SPA shell: read copy and asset paths from its same-origin JS bundle.
  if (totalText < 600 && !home.markdown) {
    const spa = await extractSpaContent(home.html, home.url).catch(() => null);
    if (spa?.text) {
      const meta = [homeExtract.title, homeExtract.description, homeExtract.jsonLd?.description].filter(Boolean).join("\n");
      homeExtract.text = `${meta}\n${spa.text}`.slice(0, 9000);
      homeExtract.images.push(...spa.images.filter((i) => !homeExtract.images.some((x) => x.src === i.src)));
      homeExtract.logoCandidates.push(...spa.logos);
      homeExtract.logoCandidates.sort((a, b) => b.score - a.score);
      totalText = pageExtracts.reduce((n, p) => n + p.extract.text.length, 0);
    }
  }

  if (totalText < 120 && homeExtract.headings.length === 0) {
    throw new CrawlError("This website didn't return readable content (it may rely heavily on JavaScript or block bots).");
  }

  await onProgress?.("assets");

  // Stylesheets → colors & fonts
  const sheetUrls = Array.from(new Set(pageExtracts.flatMap((p) => p.extract.stylesheets)))
    .filter((u) => !u.includes("fonts.googleapis.com"))
    .slice(0, 5);
  const sheets = await mapLimit(sheetUrls, 3, async (u) => {
    try {
      const r = await safeFetch(u, { accept: "text/css,*/*;q=0.1", maxBytes: 1_500_000, timeoutMs: 8000 });
      return r.status < 400 ? r.body.toString("utf8") : "";
    } catch {
      return "";
    }
  });
  const css = [...pageExtracts.map((p) => p.extract.inlineCss), ...sheets].join("\n");
  const cssInfo = analyzeCss(css, homeExtract.themeColor);

  // Logo
  let logo: CrawlResult["logo"] = null;
  const logoCandidates = [...homeExtract.logoCandidates];
  const tryInlineSvg = async () => {
    if (!homeExtract.inlineSvgLogo) return null;
    try {
      let svg = homeExtract.inlineSvgLogo;
      if (!/xmlns=/.test(svg)) svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
      if (/<(script|foreignObject)|\bon\w+=|href=["']?(?!#)/i.test(svg)) return null;
      // currentColor would rasterize as black; keep it but it is still the brand mark.
      return { ...(await rasterizeLogo(Buffer.from(svg), true)), source: "inline-svg" };
    } catch {
      return null;
    }
  };
  let svgTried = false;
  for (const cand of logoCandidates.slice(0, 6)) {
    if (!svgTried && homeExtract.inlineSvgLogo && (cand.score < 50 || homeExtract.inlineSvgScore >= cand.score)) {
      svgTried = true;
      logo = await tryInlineSvg();
      if (logo) break;
    }
    try {
      const r = await loadImage(cand.src);
      const isSvg = /svg/.test(r.contentType) || /\.svg(\?|$)/i.test(cand.src);
      const raster = await rasterizeLogo(r.body, isSvg);
      logo = { ...raster, source: cand.src };
      break;
    } catch {
      continue;
    }
  }
  if (!logo && !svgTried) logo = await tryInlineSvg();
  const logoColors = logo ? await dominantColors(logo.png).catch(() => []) : [];

  // Imagery samples for visual-style analysis
  const imageCands = Array.from(new Map(pageExtracts.flatMap((p) => p.extract.images).map((i) => [i.src, i])).values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 14);
  const images: CrawlResult["images"] = [];
  const seenDims = new Set<string>();
  await mapLimit(imageCands, 4, async (cand) => {
    if (images.length >= 8) return;
    try {
      const r = await loadImage(cand.src, 10_000_000);
      const img = sharp(r.body, { limitInputPixels: 60_000_000 });
      const meta = await img.metadata();
      if (!meta.width || meta.width < 500 || !meta.height || meta.height < 400) return;
      // Skip near-duplicates (same asset served at the same size under different URLs).
      const key = `${meta.width}x${meta.height}:${(await img.stats()).channels.map((c) => Math.round(c.mean)).join(",")}`;
      if (seenDims.has(key) || images.length >= 8) return;
      seenDims.add(key);
      const full = await sharp(r.body).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 86, mozjpeg: true }).toBuffer({ resolveWithObject: true });
      const jpeg = await sharp(full.data).resize({ width: 768, height: 768, fit: "inside" }).jpeg({ quality: 78 }).toBuffer();
      images.push({ jpeg, full: full.data, width: full.info.width, height: full.info.height, source: cand.src, alt: cand.alt });
    } catch {
      // unreachable or not an image
    }
  });

  const pages: CrawledPage[] = pageExtracts.map(({ extract, markdown }) => ({
    url: extract.url,
    title: extract.title,
    description: extract.description,
    headings: extract.headings.slice(0, 20),
    text: markdown ? markdownToText(markdown) : extract.text,
  }));

  return {
    inputUrl: input.toString(),
    finalUrl: `${finalOrigin}${new URL(home.url).pathname}`,
    siteName: homeExtract.jsonLd?.name ?? homeExtract.siteName ?? null,
    pages,
    colorCandidates: cssInfo.colors,
    logoColors,
    fontCandidates: cssInfo.fonts,
    googleFonts: Array.from(new Set(pageExtracts.flatMap((p) => p.extract.googleFonts))),
    logo,
    images,
    usedFirecrawl: home.viaFirecrawl,
  };
}
