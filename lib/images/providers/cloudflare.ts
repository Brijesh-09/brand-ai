import "server-only";
import { config } from "@/lib/config";
import { httpError, networkError } from "../http";
import { ImageGenerationError, type ImageProvider, type ImageRequest, type ProviderImage } from "../types";

type CfResponse = {
  success?: boolean;
  result?: { image?: string } | null;
  errors?: { code?: number; message?: string }[];
};

const round16 = (n: number) => Math.max(256, Math.min(2048, Math.round(n / 16) * 16));

/**
 * Cloudflare Workers AI text-to-image (FLUX.2 [klein] by default).
 * FLUX.2 models take multipart/form-data input and return JSON with a base64 `image`.
 */
export class CloudflareImageProvider implements ImageProvider {
  readonly name = "cloudflare";
  constructor(readonly model: string = config.images.cloudflare.model) {}

  assertConfigured() {
    const { accountId, apiToken } = config.images.cloudflare;
    if (!accountId || !apiToken) {
      throw new ImageGenerationError("config", "Cloudflare Workers AI is not configured. Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN.");
    }
  }

  normalizeSize(width: number, height: number) {
    // Keep the aspect ratio, cap the long edge (cost scales with 512x512 output tiles).
    const maxEdge = config.images.maxEdge;
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    return { width: round16(width * scale), height: round16(height * scale) };
  }

  private endpoint() {
    const { accountId } = config.images.cloudflare;
    return `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId!)}/ai/run/${this.model}`;
  }

  async generate(req: ImageRequest): Promise<ProviderImage> {
    this.assertConfigured();
    const form = new FormData();
    form.append("prompt", req.prompt);
    form.append("width", String(req.width));
    form.append("height", String(req.height));
    if (req.seed !== undefined) form.append("seed", String(req.seed));

    let res: Response;
    try {
      res = await fetch(this.endpoint(), {
        method: "POST",
        headers: { authorization: `Bearer ${config.images.cloudflare.apiToken}` },
        body: form,
        signal: req.signal ?? AbortSignal.timeout(config.images.timeoutMs),
      });
    } catch (err) {
      throw networkError(this.name, err);
    }

    const type = res.headers.get("content-type") ?? "";
    // Some Workers AI image models stream raw image bytes instead of JSON.
    if (res.ok && type.startsWith("image/")) {
      return { bytes: Buffer.from(await res.arrayBuffer()), mime: type };
    }

    const text = await res.text();
    if (!res.ok) throw httpError(this.name, res.status, text);

    let body: CfResponse;
    try {
      body = JSON.parse(text) as CfResponse;
    } catch {
      throw new ImageGenerationError("invalid_image", `${this.name}: unexpected non-JSON response.`);
    }
    if (body.success === false) {
      const msg = body.errors?.map((e) => e.message).filter(Boolean).join("; ") || "unknown error";
      throw httpError(this.name, 400, msg);
    }
    const image = body.result?.image;
    if (!image) throw new ImageGenerationError("invalid_image", `${this.name}: response contained no image.`);
    return { base64: image };
  }
}
