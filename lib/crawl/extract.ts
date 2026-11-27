import "server-only";
import { parse, type HTMLElement } from "node-html-parser";

export type PageExtract = {
  url: string;
  title: string;
  description: string;
  siteName: string | null;
  ogImage: string | null;
  themeColor: string | null;
  headings: string[];
  text: string;
  links: { href: string; text: string }[];
  images: { src: string; alt: string; score: number }[];
  logoCandidates: { src: string; score: number; kind: "img" | "icon" | "svg" | "jsonld" | "og" }[];
  inlineSvgLogo: string | null;
  inlineSvgScore: number;
  stylesheets: string[];
  inlineCss: string;
  googleFonts: string[];
  jsonLd: { name?: string; description?: string; logo?: string } | null;
};

const clean = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim();

function abs(href: string | undefined, base: string): string | null {
  if (!href) return null;
  const h = href.trim();
  if (!h || h.startsWith("data:") || h.startsWith("javascript:") || h.startsWith("mailto:") || h.startsWith("tel:") || h.startsWith("#")) return null;
  try {
    const u = new URL(h, base);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}

function meta(root: HTMLElement, key: string): string | null {
  const el =
    root.querySelector(`meta[property="${key}"]`) ||
    root.querySelector(`meta[name="${key}"]`) ||
    root.querySelector(`meta[itemprop="${key}"]`);
  const v = el?.getAttribute("content");
  return v ? clean(v) : null;
}

function bestFromSrcset(srcset: string | undefined): string | undefined {
  if (!srcset) return undefined;
  const parts = srcset
    .split(",")
    .map((p) => p.trim().split(/\s+/))
    .filter((p) => p[0]);
  if (parts.length === 0) return undefined;
  const scored = parts.map(([u, d]) => ({ u, w: d ? Number.parseFloat(d) || 0 : 0 }));
  scored.sort((a, b) => b.w - a.w);
  // Prefer a reasonably sized candidate rather than the absolute largest.
  return (scored.find((s) => s.w <= 1600) ?? scored[0]).u;
}

function parseJsonLd(root: HTMLElement, base: string): PageExtract["jsonLd"] {
  for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      const raw = JSON.parse(s.text);
      const nodes: unknown[] = Array.isArray(raw) ? raw : raw?.["@graph"] ? raw["@graph"] : [raw];
      for (const n of nodes as Record<string, unknown>[]) {
        const t = n?.["@type"];
        const types = Array.isArray(t) ? t : [t];
        if (types.some((x) => typeof x === "string" && /Organization|LocalBusiness|Store|Restaurant|Brand|Corporation|WebSite/.test(x))) {
          const logo = n.logo as unknown;
          const logoUrl =
            typeof logo === "string" ? logo : typeof logo === "object" && logo ? ((logo as Record<string, string>).url ?? null) : null;
          return {
            name: typeof n.name === "string" ? n.name : undefined,
            description: typeof n.description === "string" ? n.description : undefined,
            logo: abs(logoUrl ?? undefined, base) ?? undefined,
          };
        }
      }
    } catch {
      // ignore malformed JSON-LD
    }
  }
  return null;
}

export function extractPage(html: string, pageUrl: string): PageExtract {
  const root = parse(html, { comment: false, blockTextElements: { script: true, style: true, noscript: false, pre: true } });
  const base = abs(root.querySelector("base")?.getAttribute("href"), pageUrl) ?? pageUrl;

  const inlineCss = root
    .querySelectorAll("style")
    .map((s) => s.text)
    .join("\n")
    .slice(0, 400_000);
  const styleAttrs = root
    .querySelectorAll("[style]")
    .slice(0, 400)
    .map((el) => el.getAttribute("style"))
    .join(";\n");

  const stylesheets = root
    .querySelectorAll('link[rel~="stylesheet"]')
    .map((l) => abs(l.getAttribute("href"), base))
    .filter((x): x is string => !!x);

  const googleFonts = new Set<string>();
  for (const href of [...stylesheets, ...root.querySelectorAll("link").map((l) => l.getAttribute("href") ?? "")]) {
    if (href.includes("fonts.googleapis.com")) {
      try {
        const u = new URL(href, base);
        for (const fam of u.searchParams.getAll("family")) {
          for (const f of fam.split("|")) googleFonts.add(f.split(":")[0].replace(/\+/g, " ").trim());
        }
      } catch {}
    }
  }
  for (const m of inlineCss.matchAll(/fonts\.googleapis\.com\/css2?\?family=([^"')&;\s]+)/g)) {
    googleFonts.add(decodeURIComponent(m[1]).split(":")[0].replace(/\+/g, " "));
  }

  const jsonLd = parseJsonLd(root, base);
  const ogImage = abs(meta(root, "og:image") ?? meta(root, "twitter:image") ?? undefined, base);

  // Logo candidates
  const logoCandidates: PageExtract["logoCandidates"] = [];
  if (jsonLd?.logo) logoCandidates.push({ src: jsonLd.logo, score: 90, kind: "jsonld" });
  const headerish = root.querySelectorAll("header, nav, [class*=header], [class*=Header], [id*=header], [class*=navbar], [class*=logo], [class*=Logo]");
  const siteNameGuess = (meta(root, "og:site_name") ?? "").toLowerCase();
  const inHeader = new Set<HTMLElement>();
  for (const h of headerish) for (const img of h.querySelectorAll("img")) inHeader.add(img);

  let inlineSvgLogo: string | null = null;
  for (const img of root.querySelectorAll("img")) {
    const src = abs(img.getAttribute("src") ?? bestFromSrcset(img.getAttribute("srcset")) ?? img.getAttribute("data-src"), base);
    if (!src) continue;
    const alt = clean(img.getAttribute("alt"));
    // Long alt sentences ("...imitating the Stripe logo") describe photos, not logos.
    const shortAlt = alt.split(" ").length <= 4 ? alt : "";
    const hay = `${img.getAttribute("class") ?? ""} ${img.getAttribute("id") ?? ""} ${shortAlt} ${src}`.toLowerCase();
    let score = 0;
    if (Number.parseInt(img.getAttribute("width") ?? "0", 10) >= 800) score -= 40;
    if (/logo|brand|wordmark/.test(hay)) score += 60;
    if (siteNameGuess && clean(img.getAttribute("alt")).toLowerCase() === siteNameGuess) score += 45;
    if (inHeader.has(img)) score += 25;
    if (img.closest("a")?.getAttribute("href") === "/" || img.closest("a")?.getAttribute("href") === base) score += 15;
    if (/\.svg(\?|$)/.test(src)) score += 5;
    if (/sprite|icon-|avatar|flag|payment|badge|partner|client|customer|press|accordion|enterprise|case-stud|testimonial|award/.test(hay)) score -= 40;
    if (score >= 40) logoCandidates.push({ src, score, kind: "img" });
  }
  // Inline SVG logo: score candidates instead of taking the first header SVG (UI icons are SVGs too).
  let bestSvg = { score: 0, markup: "" };
  const origin = (() => {
    try {
      return new URL(base).origin;
    } catch {
      return "";
    }
  })();
  for (const svg of root.querySelectorAll("svg")) {
    const markup = svg.toString();
    if (markup.length > 120_000 || markup.length < 200) continue;
    const a = svg.closest("a");
    const href = (a?.getAttribute("href") ?? "").trim();
    const hay = `${svg.getAttribute("class") ?? ""} ${svg.getAttribute("aria-label") ?? ""} ${svg.getAttribute("id") ?? ""} ${svg.querySelector("title")?.text ?? ""} ${a?.getAttribute("class") ?? ""} ${a?.getAttribute("aria-label") ?? ""} ${a?.getAttribute("title") ?? ""} ${svg.parentNode?.getAttribute?.("class") ?? ""}`.toLowerCase();
    const isHome = href === "/" || href === "./" || href === origin || href === `${origin}/`;
    const vb = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
    const w = vb.length === 4 ? vb[2] : Number.parseFloat(svg.getAttribute("width") ?? "0");
    const h = vb.length === 4 ? vb[3] : Number.parseFloat(svg.getAttribute("height") ?? "0");
    const ratio = w && h ? w / h : 1;
    let score = 0;
    if (isHome) score += 60;
    if (/logo|wordmark|brand/.test(hay)) score += 40;
    if (siteNameGuess && hay.includes(siteNameGuess)) score += 30;
    if (ratio >= 1.8) score += 25;
    else if (ratio > 0.8 && ratio < 1.25 && w <= 32) score -= 40; // 24x24-style UI icon
    if (markup.length > 1500) score += 10;
    if (/search|cart|bag|basket|menu|hamburger|account|user|profile|close|arrow|chevron|prev|next|play|pause|social|facebook|instagram|twitter|youtube|tiktok|linkedin|pinterest|heart|wishlist|star/.test(`${hay} ${href.toLowerCase()}`)) score -= 80;
    if (score > bestSvg.score) bestSvg = { score, markup };
  }
  if (bestSvg.score >= 50) inlineSvgLogo = bestSvg.markup;
  for (const l of root.querySelectorAll('link[rel~="apple-touch-icon"], link[rel~="icon"], link[rel="shortcut icon"], link[rel="mask-icon"]')) {
    const src = abs(l.getAttribute("href"), base);
    if (!src) continue;
    const sizes = Number.parseInt(l.getAttribute("sizes")?.split("x")[0] ?? "0", 10) || 0;
    const rel = l.getAttribute("rel") ?? "";
    logoCandidates.push({ src, score: rel.includes("apple") ? 35 : sizes >= 128 || src.endsWith(".svg") ? 30 : 15, kind: "icon" });
  }

  // Images for imagery style
  const images: PageExtract["images"] = [];
  const seen = new Set<string>();
  if (ogImage) {
    images.push({ src: ogImage, alt: "Open Graph image", score: 70 });
    seen.add(ogImage);
  }
  for (const img of root.querySelectorAll("img, source")) {
    const src = abs(
      bestFromSrcset(img.getAttribute("srcset") ?? img.getAttribute("data-srcset")) ?? img.getAttribute("src") ?? img.getAttribute("data-src"),
      base,
    );
    if (!src || seen.has(src)) continue;
    seen.add(src);
    if (/\.svg(\?|$)|\.gif(\?|$)|pixel|tracking|spacer|logo|icon|sprite|avatar|badge/i.test(src)) continue;
    const w = Number.parseInt(img.getAttribute("width") ?? "0", 10);
    const alt = clean(img.getAttribute("alt"));
    let score = 20;
    if (w >= 600) score += 25;
    if (alt.length > 4) score += 10;
    if (img.closest("main, section, [class*=hero]")) score += 10;
    if (/hero|banner|cover|feature|product/i.test(`${img.getAttribute("class") ?? ""} ${src}`)) score += 15;
    images.push({ src, alt, score });
  }

  // Text content
  for (const sel of ["script", "style", "noscript", "svg", "iframe", "template"]) root.querySelectorAll(sel).forEach((n) => n.remove());
  const headings = root
    .querySelectorAll("h1, h2, h3")
    .map((h) => clean(h.text))
    .filter((t) => t.length > 2 && t.length < 200)
    .slice(0, 40);

  const links = root
    .querySelectorAll("a[href]")
    .map((a) => ({ href: abs(a.getAttribute("href"), base), text: clean(a.text).slice(0, 80) }))
    .filter((l): l is { href: string; text: string } => !!l.href)
    .slice(0, 400);

  root.querySelectorAll("nav, footer [class*=cookie], [class*=cookie], [id*=cookie]").forEach((n) => n.remove());
  const blocks = root
    .querySelectorAll("h1, h2, h3, h4, p, li, blockquote, figcaption, [class*=price], button, td")
    .map((el) => clean(el.text))
    .filter((t) => t.length > 2);
  const text = Array.from(new Set(blocks)).join("\n").slice(0, 9000);

  const metaTitle = clean(root.querySelector("title")?.text);

  return {
    url: pageUrl,
    title: metaTitle,
    description: meta(root, "description") ?? meta(root, "og:description") ?? "",
    siteName: meta(root, "og:site_name") ?? meta(root, "application-name"),
    ogImage,
    themeColor: meta(root, "theme-color"),
    headings,
    text,
    links,
    images: images.sort((a, b) => b.score - a.score).slice(0, 24),
    logoCandidates: logoCandidates.sort((a, b) => b.score - a.score),
    inlineSvgLogo,
    stylesheets: stylesheets.slice(0, 8),
    inlineCss: `${inlineCss}\n${styleAttrs}`,
    googleFonts: Array.from(googleFonts),
    jsonLd,
    inlineSvgScore: inlineSvgLogo ? bestSvg.score : 0,
  };
}

// ---------------------------------------------------------------------------
// CSS analysis: colors and fonts
// ---------------------------------------------------------------------------

export function toHex(color: string): string | null {
  const c = color.trim().toLowerCase();
  let m = c.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split("").map((x) => x + x).join("");
    if (h.length === 8) {
      if (Number.parseInt(h.slice(6, 8), 16) < 160) return null; // mostly transparent
      h = h.slice(0, 6);
    }
    return h.length === 6 ? `#${h}` : null;
  }
  m = c.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/);
  if (m) {
    if (m[4]) {
      const a = m[4].endsWith("%") ? Number.parseFloat(m[4]) / 100 : Number.parseFloat(m[4]);
      if (a < 0.6) return null;
    }
    return `#${[m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)).toString(16).padStart(2, "0")).join("")}`;
  }
  m = c.match(/^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/);
  if (m) {
    const h = Number(m[1]) / 360, s = Number(m[2]) / 100, l = Number(m[3]) / 100;
    const f = (n: number) => {
      const k = (n + h * 12) % 12;
      const a = s * Math.min(l, 1 - l);
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
  }
  return null;
}

export function saturation(hex: string) {
  const r = Number.parseInt(hex.slice(1, 3), 16) / 255;
  const g = Number.parseInt(hex.slice(3, 5), 16) / 255;
  const b = Number.parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { s: 0, l };
  const d = max - min;
  return { s: l > 0.5 ? d / (2 - max - min) : d / (max + min), l };
}

export type ColorCandidate = { hex: string; weight: number; sources: string[] };

export function analyzeCss(css: string, themeColor: string | null): { colors: ColorCandidate[]; fonts: { family: string; weight: number }[] } {
  const colors = new Map<string, ColorCandidate>();
  const add = (raw: string, weight: number, source: string) => {
    const hex = toHex(raw);
    if (!hex) return;
    const cur = colors.get(hex) ?? { hex, weight: 0, sources: [] };
    cur.weight += weight;
    if (cur.sources.length < 4 && !cur.sources.includes(source)) cur.sources.push(source);
    colors.set(hex, cur);
  };
  if (themeColor) add(themeColor, 30, "theme-color");

  const colorRe = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|hsla?\([^)]*\)/g;

  // Custom properties named like brand tokens
  for (const m of css.matchAll(/--([\w-]*(?:primary|brand|accent|secondary|main|highlight|cta)[\w-]*)\s*:\s*([^;}{]+)/gi)) {
    for (const c of m[2].match(colorRe) ?? []) add(c, 25, `--${m[1]}`);
  }
  // Rules targeting buttons / links / headers
  for (const m of css.matchAll(/([^{}]{1,300})\{([^{}]{1,2000})\}/g)) {
    const selector = m[1].toLowerCase();
    const body = m[2];
    const important = /btn|button|cta|primary|brand|accent|hero|header|nav/.test(selector);
    for (const decl of body.matchAll(/(background(?:-color)?|color|border-color|fill)\s*:\s*([^;]+)/gi)) {
      for (const c of decl[2].match(colorRe) ?? []) add(c, important ? 6 : 1, important ? selector.trim().slice(0, 40) : decl[1]);
    }
  }

  const fonts = new Map<string, number>();
  const generic = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-sans-serif|ui-serif|ui-monospace|-apple-system|blinkmacsystemfont|inherit|initial|unset|var\(.*|segoe ui|roboto|helvetica neue|helvetica|arial|noto sans|apple color emoji|segoe ui emoji|segoe ui symbol|noto color emoji|sans|emoji)$/i;
  for (const m of css.matchAll(/([^{}]{0,200})\{[^{}]*?font-family\s*:\s*([^;}]+)/gi)) {
    const selector = m[1].toLowerCase();
    const first = m[2].split(",")[0].replace(/["']/g, "").replace(/!important/, "").trim();
    if (!first || generic.test(first) || first.length > 60) continue;
    const w = /h1|h2|h3|heading|title|display|hero/.test(selector) ? 5 : /body|html|:root|p\b/.test(selector) ? 3 : 1;
    fonts.set(first, (fonts.get(first) ?? 0) + w);
  }
  for (const m of css.matchAll(/@font-face\s*\{[^}]*font-family\s*:\s*["']?([^;"'}]+)/gi)) {
    const f = m[1].trim();
    if (!generic.test(f)) fonts.set(f, (fonts.get(f) ?? 0) + 2);
  }

  return {
    colors: Array.from(colors.values()).sort((a, b) => b.weight - a.weight).slice(0, 24),
    fonts: Array.from(fonts.entries())
      .map(([family, weight]) => ({ family, weight }))
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 8),
  };
}

const RELEVANT = /about|story|who-we-are|our-|service|solution|product|shop|collection|menu|pricing|plans|feature|work|portfolio|case|team|mission|offer|treatment|class|program/i;
const IRRELEVANT = /login|signin|sign-in|signup|register|cart|checkout|account|privacy|terms|cookie|legal|careers|jobs|blog\/page|tag\/|category\/|wp-admin|feed|\.(pdf|jpg|png|zip|xml)$/i;

export function pickRelevantLinks(links: { href: string; text: string }[], origin: string, max: number) {
  const host = new URL(origin).hostname.replace(/^www\./, "");
  const scored = new Map<string, number>();
  for (const l of links) {
    let u: URL;
    try {
      u = new URL(l.href);
    } catch {
      continue;
    }
    if (u.hostname.replace(/^www\./, "") !== host) continue;
    u.search = "";
    const key = u.toString().replace(/\/$/, "");
    if (key === origin.replace(/\/$/, "")) continue;
    if (IRRELEVANT.test(u.pathname)) continue;
    const depth = u.pathname.split("/").filter(Boolean).length;
    if (depth > 3) continue;
    let score = 0;
    if (RELEVANT.test(u.pathname) || RELEVANT.test(l.text)) score += 10;
    if (/about|story|mission|who-we-are/i.test(u.pathname + l.text)) score += 6;
    score -= depth;
    scored.set(key, Math.max(scored.get(key) ?? -99, score));
  }
  const perSection = new Map<string, number>();
  const out: string[] = [];
  for (const [u, s] of Array.from(scored.entries()).sort((a, b) => b[1] - a[1])) {
    if (s <= -3 || out.length >= max) break;
    const section = new URL(u).pathname.split("/").filter(Boolean)[0] ?? "";
    const n = perSection.get(section) ?? 0;
    if (n >= 2) continue;
    perSection.set(section, n + 1);
    out.push(u);
  }
  return out;
}
