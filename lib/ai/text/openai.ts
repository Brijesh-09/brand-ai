import "server-only";
import { zodTextFormat } from "openai/helpers/zod";
import { config } from "@/lib/config";
import { openai } from "../openai";
import { TextGenerationError, type JsonRequest, type ModelTier, type TextProvider } from "./types";

/** OpenAI Responses API with strict JSON-schema structured outputs. */
export class OpenAITextProvider implements TextProvider {
  readonly name = "openai";

  model(tier: ModelTier) {
    return tier === "fast" ? config.openai.fastModel : config.openai.textModel;
  }

  assertConfigured() {
    if (!config.openai.apiKey) throw new TextGenerationError("config", "OpenAI is not configured. Set OPENAI_API_KEY.");
  }

  async generateJson(req: JsonRequest): Promise<string> {
    this.assertConfigured();
    let effort = req.effort;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await openai().responses.create(
          {
            model: this.model(req.tier),
            instructions: req.system,
            input: [{ role: "user", content: req.parts }],
            text: { format: zodTextFormat(req.zodSchema, req.schemaName) },
            ...(effort ? { reasoning: { effort } } : {}),
            ...(req.user ? { safety_identifier: req.user } : {}),
          },
          { maxRetries: 0 },
        );
        if (!res.output_text) throw new TextGenerationError("invalid_output", "OpenAI returned an empty response.", true);
        return res.output_text;
      } catch (err) {
        if (err instanceof TextGenerationError) throw err;
        const e = err as { status?: number; message?: string; headers?: Record<string, string> };
        if (e.status === 400 && effort) {
          effort = undefined; // model without reasoning support
          continue;
        }
        if (e.status === 401) throw new TextGenerationError("config", "OpenAI rejected the API key.", false, 401);
        if (e.status === 429) {
          const quota = /quota|billing/i.test(e.message ?? "");
          throw new TextGenerationError(quota ? "quota" : "rate_limited", quota ? "OpenAI quota exhausted." : "OpenAI rate limit reached.", !quota, 429);
        }
        if (e.status && e.status >= 500) throw new TextGenerationError("upstream", "OpenAI temporary error.", true, e.status);
        if (e.status) throw new TextGenerationError("bad_request", `OpenAI rejected the request: ${e.message?.slice(0, 200)}`, false, e.status);
        throw new TextGenerationError("upstream", `OpenAI network error: ${e.message ?? "unknown"}`, true);
      }
    }
    throw new TextGenerationError("bad_request", "OpenAI rejected the request configuration.");
  }
}
