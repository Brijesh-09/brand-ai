import { crawlWebsite } from "@/lib/crawl/crawl";
import { normalizeWebsiteUrl } from "@/lib/security/url";
(async () => {
  for (const bad of ["http://localhost:3000", "127.0.0.1", "http://169.254.169.254/latest", "ftp://x.com", "http://[::1]/", "foo"]) {
    try { normalizeWebsiteUrl(bad); console.log("NOT BLOCKED", bad); } catch (e) { console.log("blocked", bad, "-", (e as Error).message); }
  }
  for (const site of process.argv.slice(2)) {
    const t = Date.now();
    try {
      const r = await crawlWebsite(normalizeWebsiteUrl(site));
      console.log(site, Date.now() - t, "ms", { final: r.finalUrl, site: r.siteName, pages: r.pages.map(p => p.url), textLen: r.pages.map(p => p.text.length), colors: r.colorCandidates.slice(0, 6).map(c => c.hex + ":" + c.weight), logoColors: r.logoColors, fonts: r.fontCandidates.slice(0,4), gf: r.googleFonts, logo: r.logo && { src: r.logo.source, w: r.logo.width, h: r.logo.height }, images: r.images.map(i => i.source.slice(0, 80)) });
    } catch (e) { console.log(site, "FAILED", (e as Error).message); }
  }
})();
