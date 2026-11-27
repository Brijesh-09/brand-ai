import "server-only";
import { ImageGenerationError } from "./types";

/** Map an HTTP failure from any provider to a typed, retry-aware error. */
export function httpError(provider: string, status: number, body: string): ImageGenerationError {
  const detail = body.slice(0, 300);
  if (status === 401 || status === 403) return new ImageGenerationError("config", `${provider}: credentials rejected (${status}). Check the API token and its permissions.`, false, status);
  if (status === 429) {
    const quota = /quota|allocation|neuron|daily|billing|limit exceeded/i.test(body);
    return new ImageGenerationError(quota ? "quota" : "rate_limited", `${provider}: ${quota ? "usage allocation exhausted" : "rate limited"}.`, !quota, status);
  }
  if (status === 402) return new ImageGenerationError("quota", `${provider}: payment or quota required.`, false, status);
  if (/nsfw|safety|moderat|content polic|flagged/i.test(body)) return new ImageGenerationError("content_filtered", `${provider}: prompt was rejected by the safety filter.`, false, status);
  if (status === 408 || status === 504) return new ImageGenerationError("timeout", `${provider}: generation timed out.`, true, status);
  if (status >= 500) return new ImageGenerationError("upstream", `${provider}: temporary server error (${status}).`, true, status);
  return new ImageGenerationError("bad_request", `${provider}: request rejected (${status}): ${detail}`, false, status);
}

export function networkError(provider: string, err: unknown): ImageGenerationError {
  if (err instanceof ImageGenerationError) return err;
  const e = err as Error;
  if (e?.name === "TimeoutError" || e?.name === "AbortError") return new ImageGenerationError("timeout", `${provider}: generation timed out.`, true);
  return new ImageGenerationError("upstream", `${provider}: network error (${e?.message ?? "unknown"}).`, true);
}
