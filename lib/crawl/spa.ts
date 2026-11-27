import "server-only";
import { parse } from "node-html-parser";
import { safeFetch } from "@/lib/security/url";

/**
 * Fallback for client-rendered single-page apps (Vite/CRA/Lovable/etc.): the HTML is an empty
 * shell, but the same-origin JS bundle contains the copy and asset paths. We read human-readable
 * string literals and image paths from it. JS is only scanned as text, never executed.
 */

const DEV_NOISE =
  /\b(React|ReactDOM|undefined|null|NaN|function|prototype|Cannot|Expected|expected|must not|must be|argument|listener|router|Router|history|window\.|document\.|Invalid|Error|error|warning|Warning|deprecated|polyfill|webpack|vite|hydrat|render|component|Component|props|className|Symbol|iterator|async|await|Promise|Object|Array|JSON|Uncaught|stack|console|localStorage|unmounted|mounted|ref|key=|aria-|data-|lazy|Suspense|hook|Hook)\b/;

function decodeLiteral(s: string) {
  return s
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(Number.parseInt(h, 16)))
    .replace(/\\x([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(Number.parseInt(h, 16)))
    .replace(/\\n/g, " ")
    .replace(/\\(["'`\\])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

const UTILITY_CLASS = /^(?:[a-z]+:)*-?(?:px|py|pt|pb|pl|pr|mx|my|mt|mb|ml|mr|m|p|w|h|min|max|text|bg|from|via|to|flex|grid|col|row|border|rounded|shadow|ring|transition|duration|ease|opacity|translate|scale|rotate|inset|top|left|right|bottom|z|gap|space|items|justify|self|place|font|tracking|leading|line|overflow|object|aspect|fill|stroke|outline|cursor|select|pointer|sr|backdrop|blur|order|basis|grow|shrink)(?:-[\w./[\]%#]+)*$|^(?:hidden|block|inline|flex|grid|absolute|relative|fixed|sticky|uppercase|lowercase|capitalize|italic|truncate|container|group|peer|transform|antialiased)$/;

function looksLikeCopy(s: string) {
  if (s.length < 18 || s.length > 600) return false;
  // Real copy reads like a sentence or title: starts with a capital, digit or opening quote.
  if (!/^["“‘']?[A-Z0-9\u00C0-\u00DE]/.test(s)) return false;
  const tokens = s.split(" ");
  if (tokens.some((t) => /^[a-z-]+:[\w-]/.test(t)) || tokens.filter((t) => UTILITY_CLASS.test(t)).length >= 2) return false;
  if (/[{}<>=;|\\^~]|=>|\$\{|\/\/|https?:|\.(js|css|tsx?|png|jpe?g|svg|webp)\b/.test(s)) return false;
  if (/^[MmLlCcHhVvZz]\s?[\d.-]/.test(s)) return false; // SVG path data
  const words = s.split(" ").filter((w) => /[A-Za-zÀ-ɏ]{2,}/.test(w));
  if (words.length < 4) return false;
  const letters = (s.match(/[A-Za-zÀ-ɏ]/g) ?? []).length;
  if (letters / s.length < 0.65) return false;
  if (DEV_NOISE.test(s)) return false;
  if (/^[a-z-]+(\s[a-z-]+)*$/.test(s) && !/[.,!?'’]/.test(s)) return false; // CSS class lists
  return true;
}

export type SpaContent = { text: string; images: { src: string; alt: string; score: number }[]; logos: { src: string; score: number; kind: "img" }[] };

export async function extractSpaContent(html: string, pageUrl: string): Promise<SpaContent | null> {
  const root = parse(html);
  const origin = new URL(pageUrl).origin;
  const scripts = root
    .querySelectorAll("script[src]")
    .map((s) => {
      try {
        return new URL(s.getAttribute("src")!, pageUrl);
      } catch {
        return null;
      }
    })
    .filter((u): u is URL => !!u && u.origin === origin && /\.m?js(\?|$)/.test(u.pathname))
    .slice(0, 3);
  if (scripts.length === 0) return null;

  const copy = new Set<string>();
  const assets = new Set<string>();
  for (const src of scripts) {
    let js: string;
    try {
      const r = await safeFetch(src, { accept: "*/*", maxBytes: 5_000_000, timeoutMs: 10_000 });
      if (r.status >= 400) continue;
      js = r.body.toString("utf8");
    } catch {
      continue;
    }
    for (const m of js.matchAll(/"((?:[^"\\\n]|\\.){18,600})"|'((?:[^'\\\n]|\\.){18,600})'|`((?:[^`\\$]|\\.){18,600})`/g)) {
      const s = decodeLiteral(m[1] ?? m[2] ?? m[3] ?? "");
      if (looksLikeCopy(s)) copy.add(s);
      if (copy.size > 400) break;
    }
    for (const m of js.matchAll(/["'`](\/?(?:assets|images|img|static|media|uploads)\/[\w\-./%]+\.(?:jpe?g|png|webp|avif|svg))["'`]/gi)) {
      assets.add(new URL(m[1], origin).toString());
    }
  }

  const text = Array.from(copy).join("\n").slice(0, 9000);
  const all = Array.from(assets);
  const images = all
    .filter((u) => !/logo|icon|favicon|\.svg$/i.test(u))
    .slice(0, 40)
    .map((src) => ({ src, alt: "", score: /main|hero|cover|banner|feature|project|portfolio/i.test(src) ? 45 : 30 }));
  const logos = all.filter((u) => /logo/i.test(u.split("/").pop() ?? "")).map((src) => ({ src, score: 70, kind: "img" as const }));
  return { text, images, logos };
}
