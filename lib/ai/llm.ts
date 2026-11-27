import "server-only";
import { z } from "zod";
import { config } from "@/lib/config";
import { ConfigError } from "@/lib/supabase/admin";
import { GeminiTextProvider } from "./text/gemini";
import { OpenAITextProvider } from "./text/openai";
import { TextGenerationError, type Effort, type InputPart, type ModelTier, type TextProvider } from "./text/types";

export type { InputPart } from "./text/types";
export { TextGenerationError } from "./text/types";

/**
 * Text provider registry. Select with TEXT_GENERATION_PROVIDER (gemini | openai).
 * To add a provider, implement TextProvider and register it here.
 */
const factories: Record<string, () => TextProvider> = {
  gemini: () => new GeminiTextProvider(),
  openai: () => new OpenAITextProvider(),
};

let cached: TextProvider | null = null;
export function textProvider(): TextProvider {
  if (cached) return cached;
  const make = factories[config.text.provider];
  if (!make) throw new ConfigError(`Unknown TEXT_GENERATION_PROVIDER "${config.text.provider}". Use one of: ${Object.keys(factories).join(", ")}.`);
  cached = make();
  return cached;
}

export function imagePart(jpegOrPng: Buffer, mime = "image/jpeg"): InputPart {
  return { type: "input_image", image_url: `data:${mime};base64,${jpegOrPng.toString("base64")}`, detail: "low" };
}

// Free tiers allow few requests per minute: cap concurrent calls per server instance.
let active = 0;
const queue: (() => void)[] = [];
async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= Math.max(1, config.text.concurrency)) await new Promise<void>((r) => queue.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    queue.shift()?.();
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error("Response is not valid JSON");
  }
}

/**
 * Structured output with the configured provider:
 * schema-constrained generation → JSON parse → Zod validation, with
 *  - backoff retries on rate limits (honouring server retry hints) and transient errors,
 *  - one repair retry that feeds validation errors back to the model.
 */
export async function structured<S extends z.ZodType>(opts: {
  schema: S;
  name: string;
  system: string;
  input: string | InputPart[];
  tier?: ModelTier;
  effort?: Effort;
  user?: string;
}): Promise<z.infer<S>> {
  const provider = textProvider();
  try {
    provider.assertConfigured();
  } catch (err) {
    throw new ConfigError((err as Error).message);
  }
  const parts: InputPart[] = typeof opts.input === "string" ? [{ type: "input_text", text: opts.input }] : opts.input;
  const jsonSchema = z.toJSONSchema(opts.schema, { target: "draft-2020-12", unrepresentable: "any" }) as Record<string, unknown>;

  let repairNote: string | null = null;
  let repairs = 0;
  let lastErr: unknown;
  const maxAttempts = config.text.maxRetries + 1;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let raw: string;
    try {
      raw = await withSlot(() =>
        provider.generateJson({
          system: repairNote ? `${opts.system}\n\n${repairNote}` : opts.system,
          parts,
          jsonSchema,
          zodSchema: opts.schema,
          schemaName: opts.name,
          tier: opts.tier ?? "main",
          effort: opts.effort,
          user: opts.user,
        }),
      );
    } catch (err) {
      lastErr = err;
      const e = err as TextGenerationError;
      if (!(err instanceof TextGenerationError) || !e.retryable || attempt === maxAttempts - 1) break;
      const backoff = e.retryAfterMs ?? Math.min(30_000, 1500 * 2 ** attempt + Math.random() * 800);
      if (backoff > config.text.maxRetryWaitMs) break;
      console.warn(`[llm] ${provider.name} ${e.code}; retrying in ${Math.round(backoff)}ms`);
      await sleep(backoff);
      continue;
    }

    let parsed: unknown;
    try {
      parsed = extractJson(raw);
    } catch {
      lastErr = new TextGenerationError("invalid_output", "The AI returned malformed JSON.");
      if (repairs++ >= 1) break;
      repairNote = "Your previous reply was not valid JSON. Reply with a single JSON object only.";
      continue;
    }
    const result = opts.schema.safeParse(parsed);
    if (result.success) return result.data;
    lastErr = new TextGenerationError("invalid_output", "The AI response did not match the expected structure.");
    if (repairs++ >= 1) break;
    const issues = result.error.issues.slice(0, 8).map((i) => `- ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
    repairNote = `Your previous reply failed validation. Fix these problems and return the complete JSON object:\n${issues}`;
    console.warn(`[llm] ${opts.name} failed validation; repairing`);
  }
  throw lastErr instanceof Error ? lastErr : new TextGenerationError("upstream", "AI request failed");
}
