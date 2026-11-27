import "server-only";
import type { ZodType } from "zod";

export type InputPart =
  | { type: "input_text"; text: string }
  | { type: "input_image"; image_url: string; detail: "low" | "high" | "auto" };

export type Effort = "minimal" | "low" | "medium" | "high";
/** "main" = analysis & creative direction; "fast" = ideas, manual profiles, proofreading. */
export type ModelTier = "main" | "fast";

export type TextErrorCode = "config" | "rate_limited" | "quota" | "bad_request" | "blocked" | "invalid_output" | "timeout" | "upstream";

export class TextGenerationError extends Error {
  constructor(
    public code: TextErrorCode,
    message: string,
    public retryable = false,
    public status?: number,
    /** Server-suggested wait before retrying (ms). */
    public retryAfterMs?: number,
  ) {
    super(message);
    this.name = "TextGenerationError";
  }
}

export type JsonRequest = {
  system: string;
  parts: InputPart[];
  /** JSON Schema generated from the Zod schema. */
  jsonSchema: Record<string, unknown>;
  /** The original Zod schema, for providers with native Zod helpers (OpenAI). */
  zodSchema: ZodType;
  schemaName: string;
  tier: ModelTier;
  effort?: Effort;
  /** Opaque end-user id for abuse monitoring (never PII). */
  user?: string;
};

export interface TextProvider {
  readonly name: string;
  model(tier: ModelTier): string;
  assertConfigured(): void;
  /** Returns the model's raw JSON text. Validation happens centrally in lib/ai/llm.ts. */
  generateJson(req: JsonRequest): Promise<string>;
}
