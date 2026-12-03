/**
 * Live AI pipeline without Supabase: crawl → brand analysis → ideas → concepts → proofread
 * → images (configured provider) → render + validation. Writes PNGs and a JSON report.
 *   npm run test:pipeline -- <website> <outDir> [single,carousel,story,reel|both] [sales|reach|engagement|trust]
 */
import fs from "node:fs";
import path from "node:path";
import { analyzeBrand } from "@/lib/ai/brand";
import { createDirections, proofread } from "@/lib/ai/concepts";
import { generateIdeas } from "@/lib/ai/ideas";
import { crawlWebsite } from "@/lib/crawl/crawl";
import { decodeImage } from "@/lib/images/decode";
import { imageProvider } from "@/lib/images/registry";
import { buildImagePrompt } from "@/lib/images/service";
import { renderConcept } from "@/lib/render/render";
import { normalizeWebsiteUrl } from "@/lib/security/url";
import { videoProvider } from "@/lib/video";
import type { ContentFormat } from "@/lib/schemas";

const step = async <T>(label: string, fn: () => Promise<T>) => {
  const t = Date.now();
  process.stdout.write(`• ${label}… `);
  const r = await fn();
  console.log(`${((Date.now() - t) / 1000).toFixed(1)}s`);
  return r;
};

(async () => {
  const [site, out = ".", mode = "both", goal] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const crawl = await step(`crawl ${site}`, () => crawlWebsite(normalizeWebsiteUrl(site)));
  console.log(`  pages=${crawl.pages.length} logo=${crawl.logo?.source ?? "none"} colors=${crawl.colorCandidates.slice(0, 5).map((c) => c.hex)}`);
  const { profile, photos } = await step("brand analysis (vision)", () => analyzeBrand(crawl, "test"));
  console.log(`  website photos: ${photos.filter((p) => p.usable).length} usable of ${photos.length} (${photos.map((p) => (p.usable ? "✓ " : "✗ ") + p.description).join(" | ")})`);
  console.log(`  ${profile.businessName} | ${profile.industry} | colors ${Object.values(profile.colors).join(" ")} | fonts ${profile.fonts.heading}/${profile.fonts.body}`);
  const ideas = await step("5 content ideas", () => generateIdeas(profile, [], "test", goal));
  ideas.forEach((i) => console.log(`  - [${i.pillar}/${i.suggestedFormat}] ${i.title}`));
  const logoPng = crawl.logo?.png ?? null;
  const provider = imageProvider();
  const report: Record<string, unknown> = { profile, ideas };

  const formats = (mode === "both" ? ["single", "carousel"] : mode.split(",")) as ContentFormat[];
  for (const format of formats) {
    const idea = ideas.find((i) => i.suggestedFormat === format) ?? ideas[0];
    const dirs = await step(`${format}: 3 creative directions for "${idea.title}"`, () => createDirections({ profile, topic: idea.title, angle: idea.angle, format, count: 3, goal, user: "test" }));
    const proofed = await step(`${format}: proofread`, () => proofread(dirs, profile, "test"));
    // Free-tier friendly: images for every single concept, but only the first carousel concept.
    const withImages = format === "carousel" ? [0] : [0, 1, 2];
    for (let c = 0; c < proofed.length; c++) {
      const d = proofed[c].direction;
      console.log(`  concept ${c + 1}: "${d.name}" layout=${d.layout} tone=${d.tone} slides=${d.slides.length} prompts=${d.imagePrompts.length}`);
      const images = withImages.includes(c)
        ? await step(`  images x${d.imagePrompts.length}`, () =>
            Promise.all(d.imagePrompts.map(async (p) => (await decodeImage(await provider.generate({ prompt: buildImagePrompt(p), ...provider.normalizeSize(1080, format === "story" || format === "reel" ? 1920 : 1350) }))).data)),
          )
        : d.imagePrompts.map(() => null);
      const r = await step("  render + validate", () => renderConcept({ format, profile, direction: d, images, logoPng, proofNotes: proofed[c].notes, proofChanged: proofed[c].changed }));
      r.slides.forEach((png, i) => fs.writeFileSync(path.join(out, `${format}-c${c + 1}-s${i + 1}.png`), png));
      if (format === "reel") {
        const v = await step("  animate + encode reel", () => videoProvider().renderReel(r.layers));
        fs.writeFileSync(path.join(out, `reel-c${c + 1}.mp4`), v.mp4);
        console.log(`    reel ${v.durationSec}s, ${(v.mp4.length / 1e6).toFixed(1)} MB`);
      }
      console.log(`    validation: ${JSON.stringify(r.validation)}`);
      report[`${format}-c${c + 1}`] = { ...d, validation: r.validation };
    }
  }
  fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 2));
  console.log("done →", out);
})().catch((e) => {
  console.error("\nFAILED:", e.code ?? "", e.status ?? "", e.message);
  process.exit(1);
});
