import "server-only";
import { ApiError, GoogleGenAI, type Part, ThinkingLevel } from "@google/genai";
import { config } from "@/lib/config";
import { TextGenerationError, type JsonRequest, type ModelTier, type TextProvider } from "./types";

/** Keywords Gemini's responseJsonSchema accepts; everything else is stripped. */
const ALLOWED = new Set(["type", "format", "title", "description", "enum", "items", "prefixItems", "minItems", "maxItems", "minimum", "maximum", "anyOf", "oneOf", "properties", "additionalProperties", "required", "propertyOrdering"]);

export function toGeminiSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toGeminiSchema);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (!ALLOWED.has(k)) continue;
    if (k === "properties" && v && typeof v === "object") {
      out.properties = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([pk, pv]) => [pk, toGeminiSchema(pv)]));
      out.propertyOrdering = Object.keys(v as Record<string, unknown>);
    } else if (k === "additionalProperties") {
      if (typeof v === "object") out.additionalProperties = toGeminiSchema(v);
    } else out[k] = toGeminiSchema(v);
  }
  return out;
}

const EFFORT: Record<string, ThinkingLevel> = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

function parseRetryDelay(message: string): number | undefined {
  const m = message.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/) ?? message.match(/retry in (\d+(?:\.\d+)?)\s*s/i);
  return m ? Math.ceil(Number(m[1]) * 1000) : undefined;
}

function toPart(p: JsonRequest["parts"][number]): Part {
  if (p.type === "input_text") return { text: p.text };
  const m = p.image_url.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return { text: `[image: ${p.image_url}]` };
  return { inlineData: { mimeType: m[1], data: m[2] } };
}

/** Per-model cooldown after overload/rate-limit responses (per server instance). */
const cooldownUntil = new Map<string, number>();
const COOLDOWN_MS = 60_000;

export class GeminiTextProvider implements TextProvider {
  readonly name = "gemini";
  private client: GoogleGenAI | null = null;

  model(tier: ModelTier) {
    return tier === "fast" ? config.text.gemini.fastModel : config.text.gemini.model;
  }

  assertConfigured() {
    if (!config.text.gemini.apiKey) throw new TextGenerationError("config", "Gemini is not configured. Set GEMINI_API_KEY.");
  }

  private ai() {
    this.assertConfigured();
    // Retries are handled centrally so rate-limit waits are visible and bounded.
    this.client ??= new GoogleGenAI({ apiKey: config.text.gemini.apiKey!, httpOptions: { timeout: config.text.timeoutMs } });
    return this.client;
  }

  /**
   * Try the tier's model, then each fallback model when one is overloaded or limited.
   * Free-tier capacity and quotas are per model, so a fallback usually succeeds immediately.
   */
  async generateJson(req: JsonRequest): Promise<string> {
    const all = Array.from(new Set([this.model(req.tier), ...config.text.gemini.fallbackModels]));
    // Skip models that were overloaded/limited moments ago (unless every model is cooling down).
    const now = Date.now();
    const ready = all.filter((m) => (cooldownUntil.get(m) ?? 0) <= now);
    const models = ready.length ? ready : all;
    let last: TextGenerationError | null = null;
    for (const model of models) {
      try {
        const text = await this.generateWith(model, req);
        cooldownUntil.delete(model);
        return text;
      } catch (err) {
        if (!(err instanceof TextGenerationError)) throw err;
        last = err;
        const switchable = (err.code === "upstream" && err.status === 503) || err.code === "rate_limited" || err.code === "quota";
        if (!switchable) throw err;
        const pause = err.code === "quota" ? 60 * 60_000 : Math.max(COOLDOWN_MS, err.retryAfterMs ?? 0);
        cooldownUntil.set(model, Date.now() + pause);
        console.warn(`[gemini] ${model} ${err.code}${err.status ? ` ${err.status}` : ""}; trying next model`);
      }
    }
    throw last ?? new TextGenerationError("upstream", "No Gemini model available.", true);
  }

  private async generateWith(model: string, req: JsonRequest): Promise<string> {
    const ai = this.ai();
    const schema = toGeminiSchema(req.jsonSchema);
    let useSchema = true;
    let useThinking = !!req.effort;

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts: req.parts.map(toPart) }],
          config: {
            systemInstruction: useSchema
              ? req.system
              : `${req.system}\n\nRespond ONLY with a JSON object matching this JSON Schema (no markdown):\n${JSON.stringify(schema)}`,
            responseMimeType: "application/json",
            ...(useSchema ? { responseJsonSchema: schema } : {}),
            ...(useThinking && req.effort ? { thinkingConfig: { thinkingLevel: EFFORT[req.effort] } } : {}),
            temperature: 0.8,
          },
        });
        const block = res.promptFeedback?.blockReason;
        if (block) throw new TextGenerationError("blocked", `Gemini blocked the request (${block}).`);
        const finish = res.candidates?.[0]?.finishReason;
        if (finish && /SAFETY|PROHIBITED|BLOCKLIST|RECITATION/.test(String(finish))) {
          throw new TextGenerationError("blocked", `Gemini stopped the response (${finish}).`);
        }
        const text = res.text;
        if (!text) throw new TextGenerationError("invalid_output", `Gemini returned an empty response${finish ? ` (${finish})` : ""}.`, true);
        return text;
      } catch (err) {
        if (err instanceof TextGenerationError) throw err;
        if (err instanceof ApiError) {
          const msg = err.message ?? "";
          // Degrade gracefully if the model rejects thinking config or the schema dialect.
          if (err.status === 400 && useThinking && /thinking/i.test(msg)) {
            useThinking = false;
            continue;
          }
          if (err.status === 400 && useSchema && /schema|response_json_schema|responseJsonSchema/i.test(msg)) {
            useSchema = false;
            continue;
          }
          throw mapApiError(err);
        }
        const e = err as Error;
        if (e?.name === "AbortError" || /timed? ?out/i.test(e?.message ?? "")) throw new TextGenerationError("timeout", "Gemini request timed out.", true);
        throw new TextGenerationError("upstream", `Gemini network error: ${e?.message ?? "unknown"}`, true);
      }
    }
    throw new TextGenerationError("bad_request", "Gemini rejected the request configuration.");
  }
}

function mapApiError(err: ApiError): TextGenerationError {
  const s = err.status;
  const msg = err.message ?? "";
  if (s === 401 || s === 403 || /API key not valid|PERMISSION_DENIED/i.test(msg)) {
    return new TextGenerationError("config", "Gemini rejected the API key (check GEMINI_API_KEY).", false, s);
  }
  if (s === 429) {
    const daily = /per ?day|PerDay|daily/i.test(msg);
    return new TextGenerationError(daily ? "quota" : "rate_limited", daily ? "Gemini free-tier daily quota reached. Try again tomorrow." : "Gemini rate limit reached.", !daily, s, parseRetryDelay(msg));
  }
  if (s === 404) return new TextGenerationError("config", `Gemini model not found. Check GEMINI_TEXT_MODEL. (${msg.slice(0, 160)})`, false, s);
  if (s === 400) return new TextGenerationError("bad_request", `Gemini rejected the request: ${msg.slice(0, 200)}`, false, s);
  if (s === 503 || s === 500 || s === 502 || s === 504) return new TextGenerationError("upstream", "Gemini is temporarily overloaded.", true, s);
  return new TextGenerationError("upstream", `Gemini error (${s}): ${msg.slice(0, 200)}`, s >= 500, s);
}
