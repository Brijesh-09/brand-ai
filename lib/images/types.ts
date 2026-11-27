import "server-only";

export type ImageErrorCode =
  | "config" // provider not configured (missing credentials)
  | "rate_limited" // our own limits or provider 429
  | "quota" // provider daily allocation / billing exhausted
  | "content_filtered" // prompt or output rejected by safety filters
  | "bad_request" // provider rejected the parameters
  | "invalid_image" // response could not be decoded into a valid image
  | "timeout"
  | "upstream"; // provider 5xx / network failure

export class ImageGenerationError extends Error {
  constructor(
    public code: ImageErrorCode,
    message: string,
    public retryable = false,
    public status?: number,
  ) {
    super(message);
    this.name = "ImageGenerationError";
  }
}

export type ImageRequest = {
  prompt: string;
  width: number;
  height: number;
  seed?: number;
  /** Opaque end-user identifier for provider abuse monitoring (never PII). */
  user?: string;
  signal?: AbortSignal;
};

/** What a provider returns: raw base64 or bytes, decoded and validated by the service. */
export type ProviderImage = { base64?: string; bytes?: Buffer; mime?: string };

export interface ImageProvider {
  readonly name: string;
  readonly model: string;
  /** Throws ImageGenerationError("config") when credentials are missing. */
  assertConfigured(): void;
  /** Pixel sizes the provider can produce closest to the requested size. */
  normalizeSize(width: number, height: number): { width: number; height: number };
  generate(req: ImageRequest): Promise<ProviderImage>;
}

export type GeneratedImage = {
  data: Buffer;
  mime: "image/png" | "image/jpeg" | "image/webp";
  width: number;
  height: number;
  provider: string;
  model: string;
  durationMs: number;
  storagePath: string | null;
  recordId: string | null;
};
