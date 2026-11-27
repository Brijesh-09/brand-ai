import "server-only";
import { config } from "@/lib/config";
import { supabaseAdmin } from "@/lib/supabase/admin";

export async function uploadFile(path: string, data: Buffer, contentType: string) {
  const { error } = await supabaseAdmin()
    .storage.from(config.supabase.bucket)
    .upload(path, data, { contentType, upsert: true, cacheControl: "31536000" });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return path;
}

export async function uploadPng(path: string, data: Buffer) {
  return uploadFile(path, data, "image/png");
}

export async function downloadFile(path: string): Promise<Buffer> {
  const { data, error } = await supabaseAdmin().storage.from(config.supabase.bucket).download(path);
  if (error || !data) throw new Error(`Download failed: ${error?.message ?? "missing file"}`);
  return Buffer.from(await data.arrayBuffer());
}

/** Short-lived signed URLs for private files. */
export async function signedUrls(paths: string[], expiresIn = 60 * 60): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await supabaseAdmin().storage.from(config.supabase.bucket).createSignedUrls(paths, expiresIn);
  if (error) throw new Error(`Signing failed: ${error.message}`);
  const out: Record<string, string> = {};
  for (const item of data ?? []) if (item.path && item.signedUrl) out[item.path] = item.signedUrl;
  return out;
}
