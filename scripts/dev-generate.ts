/**
 * Dev tool: run the app's real background jobs (scan + generation) for the most recent signed-in
 * brand, then print the design decisions and QA, and save outputs locally.
 *
 *   npm run dev:generate -- --format reel [--scan https://site.com] [--photos] [--out /tmp/x]
 *   npm run dev:generate -- --show <generationId> [--out /tmp/x]
 *   npm run dev:generate -- --format single --trend [index]   (use a personalised trend pick)
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { GENERATE_STEPS, runGeneration } from "@/lib/pipeline/generate";
import { runScan, SCAN_STEPS } from "@/lib/pipeline/scan";
import { normalizeWebsiteUrl } from "@/lib/security/url";
import type { SlideFile, ValidationReport } from "@/lib/schemas";

const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 ? (process.argv[i + 1]?.startsWith("--") ? "true" : (process.argv[i + 1] ?? "true")) : null;
};

(async () => {
  const format = (arg("format") ?? "single") as "single" | "carousel" | "story" | "reel";
  const out = arg("out") ?? ".";
  fs.mkdirSync(out, { recursive: true });
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const { data: latest } = await db.from("brands").select("user_id").not("user_id", "is", null).order("updated_at", { ascending: false }).limit(1).single();
  const userId = latest!.user_id as string;

  const show = arg("show");
  const site = show ? null : arg("scan");
  if (site) {
    const url = normalizeWebsiteUrl(site);
    const { data: b } = await db.from("brands").insert({ user_id: userId, website_url: url.toString(), source: "scan", status: "scanning" }).select("id").single();
    const { data: j } = await db.from("jobs").insert({ kind: "scan", user_id: userId, brand_id: b!.id, steps: SCAN_STEPS.map((s) => ({ ...s, status: "pending" })) }).select("id").single();
    const t = Date.now();
    await runScan(j!.id, b!.id, url, `user:${userId}`);
    const { data: done } = await db.from("brands").select("status, profile, assets").eq("id", b!.id).single();
    const photos = (done!.assets as { photos?: { description: string }[] } | null)?.photos ?? [];
    console.log(`scan ${done!.status} in ${Math.round((Date.now() - t) / 1000)}s — ${(done!.profile as { businessName: string })?.businessName}; ${photos.length} website photos: ${photos.map((p) => p.description).join(" | ")}`);
  }

  const { data: brand } = await db.from("brands").select("id, ideas, assets, goal, profile, trend_picks").eq("user_id", userId).eq("status", "ready").order("updated_at", { ascending: false }).limit(1).single();
  if (arg("photos")) {
    await db.from("brands").update({ assets: { ...(brand!.assets as object), photosAuthorized: true } }).eq("id", brand!.id);
    console.log("website photos authorized");
  }
  const ideas = (brand!.ideas as { title: string; suggestedFormat: string; angle: string }[]) ?? [];
  const trendPicks = ((brand!.trend_picks as { picks?: { idea: typeof ideas[number] }[] } | null)?.picks ?? []).map((p) => p.idea);
  const idea = arg("trend") ? trendPicks[Number(arg("trend") === "true" ? 0 : arg("trend"))] : (ideas.find((i) => i.suggestedFormat === format) ?? ideas[0]);
  console.log(`brand: ${(brand!.profile as { businessName: string }).businessName} | goal: ${brand!.goal ?? "default"} | ${format}: "${idea.title}"`);

  let gen: { id: string } | null = show ? { id: show } : null;
  const t = Date.now();
  if (!gen) {
    ({ data: gen } = await db.from("generations").insert({ user_id: userId, brand_id: brand!.id, format, topic: idea.title, idea, status: "queued" }).select("id").single());
    await db.from("concepts").insert([0, 1, 2].map((position) => ({ generation_id: gen!.id, position })));
    const { data: job } = await db.from("jobs").insert({ kind: "generate", user_id: userId, brand_id: brand!.id, generation_id: gen!.id, steps: GENERATE_STEPS.map((s) => ({ ...s, status: "pending" })) }).select("id").single();
    await runGeneration(job!.id, gen!.id, null, `user:${userId}`);
  }
  const { data: g } = await db.from("generations").select("status, error").eq("id", gen!.id).single();
  console.log(`generation ${gen!.id} ${g!.status} in ${Math.round((Date.now() - t) / 1000)}s ${g!.error ?? ""}`);

  const { data: cs } = await db.from("concepts").select("position, status, direction, slides, validation, error").eq("generation_id", gen!.id).order("position");
  for (const c of cs ?? []) {
    const d = c.direction as { name: string; slides: { headline: string }[]; slideImages?: { source: string }[]; timeline?: unknown } | null;
    const v = c.validation as ValidationReport | null;
    console.log(`\n#${c.position + 1} ${c.status} — ${v?.theme ? `${v.theme.name} · ${v.theme.composition}` : "?"} — "${d?.name}" ${c.error ?? ""}`);
    if (d) console.log(`   copy: ${d.slides.map((s) => s.headline).join(" → ")}`);
    if (d?.slideImages) console.log(`   image plan: ${d.slideImages.map((s) => s.source).join(", ")} | style: ${(d as { visualStyle?: string }).visualStyle ?? "-"}`);
    if (v) {
      console.log(`   QA: fit=${v.textFit} contrast=${v.contrast.min} dims=${v.dimensions} layout=${v.layout?.pass} safe=${v.safeZones} claimsFixed=${v.claims?.fixed.length ?? 0} repetition=${v.repetition?.pass}`);
      console.log(`   assets: ${JSON.stringify(v.assets)}`);
      if (v.layout?.corrected.length) console.log(`   corrected: ${v.layout.corrected.join(" | ")}`);
      if (v.claims?.fixed.length) console.log(`   claims: ${v.claims.fixed.join(" | ")}`);
      if (v.warnings.length) console.log(`   warnings: ${v.warnings.join(" | ")}`);
    }
    for (const [i, f] of ((c.slides as SlideFile[]) ?? []).entries()) {
      const p = f.posterPath && f.kind === "video" ? [f.path, f.posterPath] : [f.path];
      for (const sp of p) {
        const { data } = await db.storage.from("creatives").download(sp);
        if (data) fs.writeFileSync(path.join(out, `${format}-c${c.position + 1}-${i + 1}${sp.endsWith(".mp4") ? ".mp4" : sp.includes("cover") ? "-cover.png" : ".png"}`), Buffer.from(await data.arrayBuffer()));
      }
    }
  }
})().catch((e) => {
  console.error("FAILED", e);
  process.exit(1);
});
