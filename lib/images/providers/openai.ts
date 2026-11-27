import "server-only";
import { openai } from "@/lib/ai/openai";
import { config } from "@/lib/config";
import { httpError, networkError } from "../http";
import { ImageGenerationError, type ImageProvider, type ImageRequest, type ProviderImage } from "../types";

/** OpenAI GPT Image models. Portrait output is 1024x1536, cropped to 4:5 by the renderer. */
export class OpenAIImageProvider implements ImageProvider {
  readonly name = "openai";
  constructor(readonly model: string = config.openai.imageModel) {}

  assertConfigured() {
    if (!config.openai.apiKey) throw new ImageGenerationError("config", "OpenAI is not configured. Set OPENAI_API_KEY.");
  }

  normalizeSize(width: number, height: number) {
    if (width === height) return { width: 1024, height: 1024 };
    return width > height ? { width: 1536, height: 1024 } : { width: 1024, height: 1536 };
  }

  async generate(req: ImageRequest): Promise<ProviderImage> {
    this.assertConfigured();
    try {
      const res = await openai().images.generate(
        {
          model: this.model,
          prompt: req.prompt,
          size: `${req.width}x${req.height}` as "1024x1536",
          quality: config.openai.imageQuality,
          n: 1,
          ...(req.user ? { user: req.user } : {}),
        },
        { signal: req.signal, maxRetries: 0 },
      );
      const b64 = res.data?.[0]?.b64_json;
      if (!b64) throw new ImageGenerationError("invalid_image", "openai: response contained no image.");
      return { base64: b64 };
    } catch (err) {
      const e = err as { status?: number; message?: string };
      if (e?.status) throw httpError(this.name, e.status, e.message ?? "");
      throw networkError(this.name, err);
    }
  }
}
