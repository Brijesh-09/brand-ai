import "server-only";
import sharp from "sharp";
import type { BrandProfile, ContentFormat, SlideFile, ValidationReport } from "@/lib/schemas";
import { uploadFile, uploadPng } from "@/lib/storage";
import { videoProvider } from "@/lib/video";
import { resolveAssets, type ResolvedAssets } from "./assets";
import { COMPOSITION_LABELS, type BrandPhoto, type RecentDesign } from "./director";
import type { UploadAsset } from "@/lib/uploads/types";
import { checkLayout, repetitionNote, shortenCopy } from "./qa";
import { FORMATS, renderDesign } from "./render";
import type { DesignDirection } from "./spec";
import { themeById } from "./themes";
import type { CompositionId } from "./types";

export type ProduceInput = {
  direction: DesignDirection;
  format: ContentFormat;
  profile: BrandProfile;
  logoPng: Buffer | null;
  photos: BrandPhoto[];
  uploads: UploadAsset[];
  /** Asset keys to avoid (recent designs + sibling concepts); shared and updated across concepts. */
  exclude?: Set<string>;
  recent: RecentDesign[];
  subject: string;
  userId: string | null;
  refId: string;
  storePrefix: string;
  version: number;
  deadline: number;
  proof: { notes: string[]; changed: boolean; claims: string[]; checked: boolean };
  onStage?: (stage: "imaging" | "rendering") => Promise<void> | void;
  /** Assets already being resolved (started in parallel with proofreading). */
  assets?: Promise<ResolvedAssets>;
};

/** Start sourcing imagery for a concept. Image directives don't depend on proofreading, so this can run in parallel with it. */
export function startAssets(o: Pick<ProduceInput, "direction" | "format" | "profile" | "photos" | "uploads" | "exclude" | "subject" | "userId" | "refId" | "storePrefix" | "deadline">) {
  return resolveAssets({ direction: o.direction, format: o.format, profile: o.profile, photos: o.photos, uploads: o.uploads, exclude: o.exclude, subject: o.subject, userId: o.userId, refId: o.refId, storePrefix: o.storePrefix, deadline: o.deadline });
}

/**
 * Produce one concept with the design engine: visual assets → deterministic render → QA with
 * targeted fixes (copy refit, composition swap, surface swap) → video for reels → upload.
 */
export async function produceDesign(o: ProduceInput): Promise<{ files: SlideFile[]; validation: ValidationReport; direction: DesignDirection }> {
  let direction = o.direction;
  const fmt = FORMATS[o.format];
  const theme = themeById(direction.theme);
  const timeLeft = () => o.deadline - Date.now();

  await o.onStage?.("imaging");
  const assets = await (o.assets ?? startAssets(o));
  direction = { ...direction, slideAssets: assets.refs };

  await o.onStage?.("rendering");
  const base = { format: o.format, profile: o.profile, logoPng: o.logoPng, images: assets.images };
  let results = await renderDesign({ ...base, direction });
  const corrected: string[] = [];

  // 1. Copy that didn't fit: rewrite to the slot limit and re-render just those slides.
  if (results.some((r) => r.report.truncated.length) && timeLeft() > 25_000) {
    try {
      const fix = await shortenCopy(direction, results, o.subject);
      const idx = Object.keys(fix.copy).map(Number);
      if (idx.length) {
        direction = { ...direction, slides: direction.slides.map((s, i) => fix.copy[i] ?? s) };
        const redo = await renderDesign({ ...base, direction, only: idx });
        results = results.map((r) => redo.find((x) => x.index === r.index && x.report.truncated.length <= r.report.truncated.length) ?? r);
        corrected.push(...fix.fixed);
      }
    } catch (err) {
      console.warn("[design] copy refit skipped", (err as Error).message);
    }
  }

  // 2. Layout problems: try the theme's next composition for the affected slides only.
  let layout = results.map((r) => checkLayout(r, fmt, direction));
  const alternatives = (theme.compositions[o.format] ?? []).filter((c) => c !== direction.composition) as CompositionId[];
  for (let i = 0; i < results.length && alternatives.length; i++) {
    if (!layout[i].issues.length) continue;
    for (const alt of alternatives) {
      const [redo] = await renderDesign({ ...base, direction, only: [results[i].index], compositionOverride: { [results[i].index]: alt } });
      const check = checkLayout(redo, fmt, direction);
      if (check.issues.length < layout[i].issues.length) {
        corrected.push(`Slide ${results[i].index + 1}: switched to ${COMPOSITION_LABELS[alt]} to fix ${layout[i].issues.length} layout issue(s)`);
        results[i] = redo;
        layout[i] = check;
        if (!check.issues.length) break;
      }
    }
  }

  // 3. Contrast: if any slide is under WCAG AA, try the theme's other surfaces for the whole concept.
  let minContrast = Math.min(...results.map((r) => r.minContrast));
  if (minContrast < 4.5) {
    for (const surface of theme.style.surfaces.filter((s) => s !== direction.surface)) {
      const candidate = { ...direction, surface };
      const redo = await renderDesign({ ...base, direction: candidate });
      const c = Math.min(...redo.map((r) => r.minContrast));
      if (c > minContrast) {
        corrected.push(`Switched to a ${surface} surface to raise contrast to ${c.toFixed(1)}:1`);
        direction = candidate;
        results = redo;
        minContrast = c;
        layout = results.map((r) => checkLayout(r, fmt, direction));
      }
      if (minContrast >= 4.5) break;
    }
  }

  // 4. Dimensions.
  let dimensions = true;
  for (const r of results) {
    const meta = await sharp(r.png).metadata();
    if (meta.width !== fmt.w || meta.height !== fmt.h) dimensions = false;
  }

  // 5. Upload (reels: animate the layers along the scene timeline).
  let files: SlideFile[];
  if (o.format === "reel") {
    const video = await videoProvider().renderReel(
      results.map((r) => r.layers!),
      { timeline: direction.timeline ?? undefined, fadeSec: theme.animation.transitionSec },
    );
    const [mp4Path, posterPath] = await Promise.all([
      uploadFile(`${o.storePrefix}/v${o.version}-reel.mp4`, video.mp4, "video/mp4"),
      uploadPng(`${o.storePrefix}/v${o.version}-cover.png`, results[0].png),
    ]);
    files = [{ path: mp4Path, kind: "video", width: fmt.w, height: fmt.h, durationSec: video.durationSec, posterPath }];
  } else {
    files = await Promise.all(results.map(async (r) => ({ path: await uploadPng(`${o.storePrefix}/v${o.version}-${r.index + 1}.png`, r.png), kind: "image" as const, width: fmt.w, height: fmt.h })));
  }

  // 6. Report.
  const truncatedLeft = results.flatMap((r) => r.report.truncated.map((t) => `Slide ${r.index + 1}: ${t} shortened to fit`));
  const layoutIssues = layout.flatMap((l) => l.issues);
  const palette = new Set(Object.values(o.profile.colors).map((c) => c.toUpperCase()));
  const repetition = repetitionNote(direction, o.recent);
  const warnings = [
    ...truncatedLeft,
    ...layoutIssues,
    ...assets.notes,
    ...results.flatMap((r) => r.imageNotes),
    ...(minContrast < 4.5 ? [`Lowest text contrast is ${minContrast.toFixed(1)}:1`] : []),
    ...(assets.credits.length ? [`Stock: ${Array.from(new Set(assets.credits)).join("; ")}`] : []),
  ];
  const validation: ValidationReport = {
    dimensions,
    contrast: { min: Number(minContrast.toFixed(2)), pass: minContrast >= 4.5 },
    textFit: truncatedLeft.length === 0,
    proofread: { changed: o.proof.changed, notes: o.proof.notes },
    brand: { paletteOnly: palette.has(o.profile.colors.primary.toUpperCase()), logo: !!o.logoPng },
    imageFallback: direction.slideImages.some((s, i) => s.source !== "none" && !(assets.images[i]?.hero ?? assets.images[i]?.accent)),
    warnings,
    layout: { pass: layoutIssues.length === 0, issues: layoutIssues, corrected },
    safeZones: layout.every((l) => l.safe),
    assets: assets.stats,
    claims: { checked: o.proof.checked, fixed: o.proof.claims },
    repetition: { pass: !repetition, note: repetition },
    theme: { id: theme.id, name: theme.name, composition: COMPOSITION_LABELS[direction.composition] },
  };
  return { files, validation, direction };
}
