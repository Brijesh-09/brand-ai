/**
 * Render every theme × composition preview offline (no API keys). Writes one contact sheet per format.
 *   npm run test:themes -- <outDir>
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { FORMATS, renderDesign } from "@/lib/design/render";
import type { DesignDirection } from "@/lib/design/spec";
import { THEMES } from "@/lib/design/themes";
import type { BrandProfile, ContentFormat } from "@/lib/schemas";

const profile: BrandProfile = {
  businessName: "Fern & Ember", tagline: "", description: "", industry: "", products: [], targetAudience: "", positioning: "", customerProblems: [], personality: [], voice: "", visualStyle: "", imageryStyle: "",
  colors: { primary: "#2F5D50", secondary: "#C9A27E", accent: "#E8B04B", background: "#F7F3EE", text: "#1E2421" },
  fonts: { heading: "Fraunces", body: "DM Sans", detected: [] }, logoUrl: null, website: "https://fernandember.com",
};

(async () => {
  const out = process.argv[2] ?? ".";
  fs.mkdirSync(out, { recursive: true });
  const photo = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1280"><defs><radialGradient id="g" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#f6dcbc"/><stop offset=".55" stop-color="#a8764f"/><stop offset="1" stop-color="#3b2a20"/></radialGradient></defs><rect width="1024" height="1280" fill="url(#g)"/><circle cx="560" cy="560" r="200" fill="#fff4e2" opacity=".85"/><rect x="420" y="760" width="280" height="330" rx="24" fill="#efe6d8"/></svg>`)).png().toBuffer();
  for (const format of ["single", "story"] as ContentFormat[]) {
    const tiles: Buffer[] = [];
    const fmt = FORMATS[format];
    for (const theme of THEMES) {
      const comps = theme.compositions[format] ?? [];
      for (const composition of comps.slice(0, 2)) {
        const dir = {
          engine: "design-v1", theme: theme.id, composition, surface: theme.style.surfaces[0], timeline: null,
          name: theme.name, direction: "", storytelling: "", layout: "editorial", tone: "light", imagePrompts: [], cta: null, caption: "", hashtags: [],
          slideImages: [{ source: "generate", brandPhoto: null, stockQuery: null, prompt: "x" }],
          slides: [{ role: "cover", kicker: "Candle care", headline: "Your first burn decides every burn after it", body: "Let the wax melt to the edges the first time you light it.", bullets: null, stat: null, useImage: true }],
        } as unknown as DesignDirection;
        const useImg = theme.imagery !== "type" || composition === "poster" || composition === "sidebar";
        const [r] = await renderDesign({ format, profile, direction: dir, images: [useImg ? { hero: photo } : {}], logoPng: null });
        const issues = r.report.truncated.length ? ` truncated:${r.report.truncated.join("/")}` : "";
        console.log(`${format.padEnd(6)} ${theme.id.padEnd(10)} ${composition.padEnd(9)} contrast ${r.minContrast.toFixed(2)}${issues}`);
        tiles.push(await sharp(r.png).resize(270, Math.round(270 * fmt.h / 1080)).toBuffer());
      }
    }
    const th = Math.round(270 * fmt.h / 1080);
    const cols = 5;
    const rows = Math.ceil(tiles.length / cols);
    await sharp({ create: { width: cols * 278, height: rows * (th + 8), channels: 3, background: "#777" } })
      .composite(tiles.map((input, i) => ({ input, left: (i % cols) * 278, top: Math.floor(i / cols) * (th + 8) })))
      .jpeg({ quality: 82 })
      .toFile(path.join(out, `themes-${format}.jpg`));
  }
})();
