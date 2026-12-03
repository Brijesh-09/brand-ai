/**
 * Dev tool: exercise uploads + visual swaps against the real DB for the latest signed-in brand.
 *   npm run dev:visuals -- --out <dir> [--image <path-to-jpg>]
 * 1) uploads an image (website photo by default) and prints Gemini's analysis
 * 2) generates a single post using it as the main subject
 * 3) swaps concept 1's visual to a designed backdrop, then to a new AI image
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { GENERATE_STEPS, runGeneration } from "@/lib/pipeline/generate";
import { runVisualSwap, VISUAL_STEPS, type VisualSwap } from "@/lib/pipeline/visual";
import type { SlideFile, ValidationReport } from "@/lib/schemas";
import { saveUpload } from "@/lib/uploads/service";

const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > -1 ? process.argv[i + 1] : null;
};

(async () => {
  const out = arg("out") ?? ".";
  fs.mkdirSync(out, { recursive: true });
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!);
  const { data: brand } = await db.from("brands").select("id, user_id, assets, ideas").eq("status", "ready").not("user_id", "is", null).order("updated_at", { ascending: false }).limit(1).single();
  const userId = brand!.user_id as string;
  const viewer = { kind: "user" as const, userId, email: null, subject: `user:${userId}`, ipHash: null };

  let bytes: Buffer;
  if (arg("image")) bytes = fs.readFileSync(arg("image")!);
  else {
    const p = (brand!.assets as { photos: { path: string }[] }).photos[1].path;
    const { data } = await db.storage.from("creatives").download(p);
    bytes = Buffer.from(await data!.arrayBuffer());
  }
  let t = Date.now();
  const up = await saveUpload(viewer as never, brand!.id, new File([new Uint8Array(bytes)], "test.jpg", { type: "image/jpeg" }));
  console.log(`upload ${up.id} ${up.width}x${up.height} in ${Date.now() - t}ms\n  analysis: ${JSON.stringify(up.analysis)}`);

  const save = async (genId: string, tag: string) => {
    const { data: cs } = await db.from("concepts").select("position, status, direction, slides, validation, error, version").eq("generation_id", genId).order("position");
    for (const c of cs ?? []) {
      const v = c.validation as ValidationReport | null;
      const d = c.direction as { name: string; visualStyle?: string; slideImages: { source: string }[] } | null;
      console.log(`  #${c.position + 1} v${c.version} ${c.status} ${v?.theme?.name}/${v?.theme?.composition} style=${d?.visualStyle} plan=${d?.slideImages.map((s) => s.source).join(",")} assets=${JSON.stringify(v?.assets)} ${c.error ?? ""}`);
      const f = (c.slides as SlideFile[])[0];
      if (f) {
        const { data } = await db.storage.from("creatives").download(f.path);
        if (data) fs.writeFileSync(path.join(out, `${tag}-c${c.position + 1}.png`), Buffer.from(await data.arrayBuffer()));
      }
    }
    return cs ?? [];
  };

  t = Date.now();
  const { data: gen } = await db.from("generations").insert({ user_id: userId, brand_id: brand!.id, format: "single", topic: "The detail that makes bespoke joinery last", uploads: [{ id: up.id, role: "subject" }], status: "queued" }).select("id").single();
  await db.from("concepts").insert([0, 1, 2].map((position) => ({ generation_id: gen!.id, position })));
  const { data: job } = await db.from("jobs").insert({ kind: "generate", user_id: userId, brand_id: brand!.id, generation_id: gen!.id, steps: GENERATE_STEPS.map((s) => ({ ...s, status: "pending" })) }).select("id").single();
  await runGeneration(job!.id, gen!.id, null, `user:${userId}`);
  console.log(`\ngeneration with upload in ${Math.round((Date.now() - t) / 1000)}s`);
  const cs = await save(gen!.id, "upload");

  const { data: c1 } = await db.from("concepts").select("id").eq("generation_id", gen!.id).eq("position", 0).single();
  for (const swap of [{ source: "abstract", abstract: "mesh" }, { source: "generate" }] as VisualSwap[]) {
    t = Date.now();
    const { data: j } = await db.from("jobs").insert({ kind: "regenerate", user_id: userId, brand_id: brand!.id, generation_id: gen!.id, steps: VISUAL_STEPS.map((s) => ({ ...s, status: "pending" })) }).select("id").single();
    await runVisualSwap(j!.id, c1!.id, null, swap, `user:${userId}`);
    console.log(`\nswap → ${swap.source} in ${Math.round((Date.now() - t) / 1000)}s`);
    await save(gen!.id, `swap-${swap.source}`);
  }
  void cs;
})().catch((e) => {
  console.error("FAILED", e);
  process.exit(1);
});
