/**
 * Offline check of the visual asset engine (no API keys): abstract backdrops, style grading,
 * contain-fit for preserved subjects, and a reel mixing a video clip, a graded still and an
 * animated abstract backdrop.   npm run test:visuals -- <outDir>
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import sharp from "sharp";
import { renderDesign } from "@/lib/design/render";
import type { DesignDirection } from "@/lib/design/spec";
import { ABSTRACT_KINDS, VISUAL_STYLES } from "@/lib/design/types";
import { renderAbstract } from "@/lib/design/visuals/abstract";
import { posterFrame } from "@/lib/video/motion";
import { videoProvider } from "@/lib/video";
import type { BrandProfile } from "@/lib/schemas";

const profile: BrandProfile = {
  businessName: "Fern & Ember", tagline: "", description: "", industry: "", products: [], targetAudience: "", positioning: "", customerProblems: [], personality: [], voice: "", visualStyle: "", imageryStyle: "",
  colors: { primary: "#2F5D50", secondary: "#C9A27E", accent: "#E8B04B", background: "#F7F3EE", text: "#1E2421" },
  fonts: { heading: "Fraunces", body: "DM Sans", detected: [] }, logoUrl: null, website: "https://fernandember.com",
};
const pal = { primary: "#2F5D50", secondary: "#C9A27E", accent: "#E8B04B", background: "#F7F3EE", deep: "#142A24" };

const dir = (o: Partial<DesignDirection>) =>
  ({
    engine: "design-v1", theme: "atelier", composition: "fullbleed", surface: "dark", timeline: null, name: "t", direction: "", storytelling: "", layout: "immersive", tone: "dark", imagePrompts: [], cta: null, caption: "", hashtags: [],
    slideImages: [{ source: "generate", brandPhoto: null, upload: null, stockQuery: null, abstract: null, brief: null, prompt: "x" }],
    slides: [{ role: "cover", kicker: "Candle care", headline: "Your first burn decides every burn after it", body: "Let the wax melt to the edges the first time.", bullets: null, stat: null, useImage: true }],
    ...o,
  }) as DesignDirection;

(async () => {
  const out = process.argv[2] ?? ".";
  fs.mkdirSync(out, { recursive: true });
  // 1. Abstract kinds.
  const tiles = await Promise.all(ABSTRACT_KINDS.map(async (k, i) => sharp(await renderAbstract(k, 1000 + i, pal, 1080, 1350)).resize(216, 270).toBuffer()));
  await sharp({ create: { width: 216 * tiles.length, height: 270, channels: 3, background: "#000" } }).composite(tiles.map((input, i) => ({ input, left: i * 216, top: 0 }))).jpeg().toFile(path.join(out, "abstract.jpg"));

  // 2. Styles on one photo (fullbleed post).
  const photo = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1500"><defs><radialGradient id="g" cx="40%" cy="35%" r="75%"><stop offset="0" stop-color="#f6dcbc"/><stop offset=".55" stop-color="#a8764f"/><stop offset="1" stop-color="#3b2a20"/></radialGradient></defs><rect width="1200" height="1500" fill="url(#g)"/><circle cx="600" cy="560" r="220" fill="#fff4e2" opacity=".85"/><rect x="460" y="800" width="280" height="330" rx="24" fill="#efe6d8"/></svg>`)).png().toBuffer();
  const styled = [];
  for (const s of VISUAL_STYLES) {
    const [r] = await renderDesign({ format: "single", profile, direction: dir({ visualStyle: s }), images: [{ hero: photo }], logoPng: null });
    styled.push(await sharp(r.png).resize(216, 270).toBuffer());
  }
  await sharp({ create: { width: 216 * styled.length, height: 270, channels: 3, background: "#000" } }).composite(styled.map((input, i) => ({ input, left: i * 216, top: 0 }))).jpeg().toFile(path.join(out, "styles.jpg"));

  // 3. Preserved wide product shot in a tall frame: contain-fit (nothing cropped) vs cover.
  const product = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="#e9e4dc"/><rect x="200" y="250" width="1200" height="420" rx="40" fill="#2F5D50"/><circle cx="300" cy="460" r="60" fill="#E8B04B"/><circle cx="1300" cy="460" r="60" fill="#E8B04B"/></svg>`)).png().toBuffer();
  for (const fit of ["contain", "cover"] as const) {
    const [r] = await renderDesign({ format: "story", profile, direction: dir({ theme: "showroom", composition: "frame", surface: "light" }), images: [{ hero: product, preserve: true, fit }], logoPng: null });
    await sharp(r.png).resize(360).toFile(path.join(out, `subject-${fit}.png`));
  }

  // 4. Reel: video clip scene (matted overlay) → cinematic still → parallax abstract.
  const ff = (process.env.FFMPEG_PATH || (createRequire(import.meta.url)("ffmpeg-static") as string));
  const clipPath = path.join(out, "clip.mp4");
  execFileSync(ff, ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=720x1280:rate=30", "-t", "5", "-pix_fmt", "yuv420p", clipPath]);
  const clip = fs.readFileSync(clipPath);
  const poster = await posterFrame(clip);
  const abs = await renderAbstract("mesh", 42, pal, 1080, 1920);
  const reelDir = dir({
    theme: "atelier",
    composition: "fullbleed",
    visualStyle: "cinematic",
    slides: [0, 1, 2].map((i) => ({ role: i === 0 ? "cover" : i === 2 ? "cta" : "point", kicker: null, headline: ["Light it right", "Trim the wick", "Burn it slow"][i], body: null, bullets: null, stat: null, useImage: true })),
    slideImages: [0, 1, 2].map(() => ({ source: "generate", brandPhoto: null, upload: null, stockQuery: null, abstract: null, brief: null, prompt: "x" })),
    timeline: [
      { durationSec: 3, imageMotion: "push-in", textIn: "rise", transition: "fade" },
      { durationSec: 3, imageMotion: "cinematic", textIn: "fade", transition: "smoothleft" },
      { durationSec: 3.5, imageMotion: "parallax", textIn: "slide-left", transition: "fade" },
    ],
  });
  const t0 = Date.now();
  const results = await renderDesign({ format: "reel", profile, direction: reelDir, images: [{ hero: poster, video: clip }, { hero: photo }, { hero: abs, preserve: true }], logoPng: null });
  console.log(`layers in ${Date.now() - t0}ms; scene 1 video overlay: ${!!results[0].layers?.video}`);
  const ov = results[0].layers!.video!.overlay;
  await sharp(ov).resize(270).toFile(path.join(out, "overlay.png"));
  const t1 = Date.now();
  const reel = await videoProvider().renderReel(results.map((r) => r.layers!), { timeline: reelDir.timeline!, fadeSec: 0.5 });
  fs.writeFileSync(path.join(out, "reel.mp4"), reel.mp4);
  console.log(`reel ${reel.durationSec}s, ${(reel.mp4.length / 1e6).toFixed(1)} MB in ${Date.now() - t1}ms`);
  execFileSync(ff, ["-y", "-loglevel", "error", "-i", path.join(out, "reel.mp4"), "-vf", "fps=1/1.6,scale=216:-1,tile=6x1", "-frames:v", "1", path.join(out, "reel-strip.png")]);
})().catch((e) => {
  console.error("FAILED", e);
  process.exit(1);
});
