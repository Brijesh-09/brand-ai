import "server-only";
import crypto from "node:crypto";
import sharp, { type Metadata, type Sharp } from "sharp";
import { imagePart, structured } from "@/lib/ai/llm";
import { config } from "@/lib/config";
import { withBudget } from "@/lib/budget";
import { HttpError } from "@/lib/errors";
import { ownerColumns } from "@/lib/owner";
import type { Viewer } from "@/lib/security/identity";
import { downloadFile, signedUrls, uploadFile } from "@/lib/storage";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { UploadAnalysisSchema, type GenerationUpload, type UploadAnalysis, type UploadAsset } from "./types";

export type UploadView = { id: string; url: string | null; width: number; height: number; analysis: UploadAnalysis | null; createdAt: string };

const ownerKey = (v: Viewer) => (v.kind === "user" ? `users/${v.userId}` : `guests/${v.guestId}`);

/** Gemini image understanding for an upload (one fast call). Null if analysis is unavailable. */
export async function analyzeUpload(buf: Buffer, user?: string, budgetMs = config.limits.uploadAnalysisBudgetMs): Promise<UploadAnalysis | null> {
  try {
    const small = await sharp(buf).resize(768, 768, { fit: "inside" }).flatten({ background: "#ffffff" }).jpeg({ quality: 80 }).toBuffer();
    // Analysis is helpful but optional: never hold an upload for longer than the budget.
    const res = await withBudget(structured({
      schema: UploadAnalysisSchema,
      name: "upload_analysis",
      tier: "fast",
      user,
      system:
        "You are a photo editor preparing a client's own image for their Instagram design. Describe exactly what is shown, without guessing brand names or identities of people. Locate the main subject's centre. Suggest the role: subject (a product, person or object to feature whole), background (a scene or texture that can sit behind text), or style (a mood/reference image).",
      input: [{ type: "input_text", text: "Analyse this image." }, imagePart(small)],
    }), budgetMs, "upload analysis");
    if (!res) return null;
    // Keep only valid hex colours.
    const colors = res.colors.map((c) => (c.startsWith("#") ? c : `#${c}`).slice(0, 7)).filter((c) => /^#[0-9a-fA-F]{6}$/.test(c));
    return { ...res, colors };
  } catch (err) {
    console.warn("[uploads] analysis skipped", (err as Error).message);
    return null;
  }
}

/**
 * Validate, normalise and store an uploaded image privately. The file is fully decoded and
 * re-encoded (which strips EXIF/GPS metadata and rejects anything that isn't a real image),
 * capped at 2400px, and analysed by Gemini.
 */
export async function saveUpload(viewer: Viewer, brandId: string | null, file: File): Promise<UploadView> {
  if (file.size > config.limits.uploadMaxBytes) throw new HttpError(413, `Images must be under ${Math.round(config.limits.uploadMaxBytes / 1_000_000)} MB.`);
  if (!/^image\/(jpeg|png|webp|avif)$/i.test(file.type || "")) throw new HttpError(415, "Please upload a JPG, PNG, WebP or AVIF image.");
  const input = Buffer.from(await file.arrayBuffer());
  let img: Sharp;
  let meta: Metadata;
  try {
    img = sharp(input, { failOn: "error", limitInputPixels: 60_000_000 }).rotate();
    meta = await img.metadata();
  } catch {
    throw new HttpError(415, "That file isn't a readable image.");
  }
  if ((meta.width ?? 0) < 300 || (meta.height ?? 0) < 300) throw new HttpError(422, "That image is too small. Please use one at least 300 px wide.");
  const alpha = !!meta.hasAlpha;
  const resized = img.resize(2400, 2400, { fit: "inside", withoutEnlargement: true });
  const { data, info } = alpha ? await resized.png({ compressionLevel: 8 }).toBuffer({ resolveWithObject: true }) : await resized.jpeg({ quality: 90, mozjpeg: true }).toBuffer({ resolveWithObject: true });
  const id = crypto.randomUUID();
  const mime = alpha ? "image/png" : "image/jpeg";
  const path = await uploadFile(`uploads/${ownerKey(viewer)}/${id}.${alpha ? "png" : "jpg"}`, data, mime);
  const analysis = await analyzeUpload(data, viewer.subject);
  const { data: row, error } = await supabaseAdmin()
    .from("uploads")
    .insert({ id, ...ownerColumns(viewer), brand_id: brandId, path, mime, width: info.width, height: info.height, bytes: data.length, analysis })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  const urls = await signedUrls([path]).catch(() => ({}) as Record<string, string>);
  return { id: row.id, url: urls[path] ?? null, width: info.width, height: info.height, analysis, createdAt: row.created_at };
}

type UploadRow = { id: string; user_id: string | null; guest_id: string | null; path: string; width: number; height: number; analysis: UploadAnalysis | null; created_at: string };

const ownedBy = (r: UploadRow, v: Viewer) => (v.kind === "user" ? r.user_id === v.userId : r.guest_id === v.guestId);

export async function listUploads(viewer: Viewer, limit = 24): Promise<UploadView[]> {
  const col = viewer.kind === "user" ? "user_id" : "guest_id";
  const val = viewer.kind === "user" ? viewer.userId : viewer.guestId;
  const { data } = await supabaseAdmin().from("uploads").select("*").eq(col, val).order("created_at", { ascending: false }).limit(limit);
  const rows = (data ?? []) as UploadRow[];
  const urls = await signedUrls(rows.map((r) => r.path)).catch(() => ({}) as Record<string, string>);
  return rows.map((r) => ({ id: r.id, url: urls[r.path] ?? null, width: r.width, height: r.height, analysis: r.analysis, createdAt: r.created_at }));
}

/** Uploads the viewer owns, in the requested order (silently drops anything else). */
export async function ownedUploads(viewer: Viewer, ids: string[]): Promise<UploadRow[]> {
  if (!ids.length) return [];
  const { data } = await supabaseAdmin().from("uploads").select("*").in("id", ids);
  const rows = ((data ?? []) as UploadRow[]).filter((r) => ownedBy(r, viewer));
  return ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is UploadRow => !!r);
}

/** Finish an analysis that didn't fit in the upload request (runs after the response). */
export async function completeAnalysis(id: string, user?: string) {
  const db = supabaseAdmin();
  const { data: row } = await db.from("uploads").select("path, analysis").eq("id", id).maybeSingle();
  if (!row || row.analysis) return;
  const buf = await downloadFile(row.path as string).catch(() => null);
  const analysis = buf ? await analyzeUpload(buf, user, 120_000) : null;
  if (analysis) await db.from("uploads").update({ analysis }).eq("id", id);
}

export async function deleteUpload(viewer: Viewer, id: string) {
  const [row] = await ownedUploads(viewer, [id]);
  if (!row) throw new HttpError(404, "We couldn't find that image.");
  await supabaseAdmin().from("uploads").delete().eq("id", id);
  // Keep the file if a generated design still references it; it is private either way.
}

/** Load a generation's uploads (owner-checked by the generation's owner) as design-engine assets. */
export async function generationUploads(gen: { user_id: string | null; guest_id: string | null; uploads?: unknown }): Promise<UploadAsset[]> {
  const list = (Array.isArray(gen.uploads) ? gen.uploads : []) as GenerationUpload[];
  if (!list.length) return [];
  const { data } = await supabaseAdmin().from("uploads").select("*").in("id", list.map((u) => u.id));
  const rows = ((data ?? []) as UploadRow[]).filter((r) => (gen.user_id ? r.user_id === gen.user_id : r.guest_id === gen.guest_id));
  return list.flatMap((u, index) => {
    const r = rows.find((x) => x.id === u.id);
    return r ? [{ index, id: r.id, path: r.path, width: r.width, height: r.height, role: u.role, analysis: r.analysis }] : [];
  });
}
