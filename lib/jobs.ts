import "server-only";
import type { JobStep } from "@/lib/schemas";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ownerColumns, type Viewer } from "@/lib/security/identity";

export const STALE_JOB_MS = 8 * 60 * 1000;

export async function createJob(opts: {
  kind: "scan" | "generate" | "regenerate";
  viewer: Viewer;
  brandId?: string | null;
  generationId?: string | null;
  steps: { key: string; label: string }[];
}) {
  const { data, error } = await supabaseAdmin()
    .from("jobs")
    .insert({
      kind: opts.kind,
      ...ownerColumns(opts.viewer),
      brand_id: opts.brandId ?? null,
      generation_id: opts.generationId ?? null,
      steps: opts.steps.map((s) => ({ ...s, status: "pending" })),
    })
    .select("id")
    .single();
  if (error) throw new Error(`Could not create job: ${error.message}`);
  return data.id as string;
}

/** Tracks honest, real-time progress for a background job. */
export class JobTracker {
  private steps: JobStep[] = [];
  constructor(public id: string) {}

  async start() {
    const { data } = await supabaseAdmin().from("jobs").select("steps, attempts").eq("id", this.id).single();
    this.steps = ((data?.steps as JobStep[]) ?? []).map((s) => ({ ...s, status: "pending" }));
    await supabaseAdmin()
      .from("jobs")
      .update({ status: "running", attempts: ((data?.attempts as number) ?? 0) + 1, steps: this.steps, error: null })
      .eq("id", this.id);
  }

  /** Mark a step active; every earlier step becomes done. */
  async step(key: string) {
    const idx = this.steps.findIndex((s) => s.key === key);
    this.steps = this.steps.map((s, i) => ({ ...s, status: i < idx ? "done" : i === idx ? "active" : s.status === "failed" ? "failed" : "pending" }));
    await supabaseAdmin().from("jobs").update({ steps: this.steps }).eq("id", this.id);
  }

  async succeed() {
    this.steps = this.steps.map((s) => ({ ...s, status: "done" }));
    await supabaseAdmin().from("jobs").update({ status: "succeeded", steps: this.steps }).eq("id", this.id);
  }

  async fail(message: string) {
    this.steps = this.steps.map((s) => ({ ...s, status: s.status === "active" ? "failed" : s.status }));
    await supabaseAdmin().from("jobs").update({ status: "failed", steps: this.steps, error: message.slice(0, 500) }).eq("id", this.id);
  }
}

export function friendlyError(err: unknown): string {
  const e = err as { status?: number; message?: string; code?: string; name?: string };
  // Provider errors carry curated, user-safe messages (quota reached, bad key, blocked prompt...).
  if ((e?.name === "TextGenerationError" || e?.name === "ImageGenerationError") && e.code && ["quota", "config", "blocked", "content_filtered", "rate_limited"].includes(e.code) && e.message) {
    return e.message;
  }
  if (e?.status === 429) return "Our AI provider is busy right now. Please try again in a minute.";
  if (e?.status === 401) return "The AI service is not configured correctly (invalid API key).";
  if (e?.status && e.status >= 500) return "Our AI provider had a temporary problem. Please try again.";
  if (e?.message && e.message.length < 200 && !/supabase|postgres|undefined|null/i.test(e.message)) return e.message;
  return "Something went wrong while processing. Please try again.";
}
