import "server-only";
import { config } from "@/lib/config";
import { CloudflareImageProvider } from "./providers/cloudflare";
import { OpenAIImageProvider } from "./providers/openai";
import { ImageGenerationError, type ImageProvider } from "./types";

/**
 * Provider registry. To add a provider (Gemini, fal.ai FLUX, Replicate...), implement
 * ImageProvider and register a factory here; nothing else in the app changes.
 */
const factories: Record<string, () => ImageProvider> = {
  cloudflare: () => new CloudflareImageProvider(),
  openai: () => new OpenAIImageProvider(),
};

let cached: ImageProvider | null = null;

export function imageProvider(): ImageProvider {
  if (cached) return cached;
  const name = config.images.provider;
  const make = factories[name];
  if (!make) {
    throw new ImageGenerationError("config", `Unknown IMAGE_GENERATION_PROVIDER "${name}". Use one of: ${Object.keys(factories).join(", ")}.`);
  }
  cached = make();
  return cached;
}

export const supportedImageProviders = () => Object.keys(factories);
