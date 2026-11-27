import "server-only";
import OpenAI from "openai";
import { config } from "@/lib/config";
import { ConfigError } from "@/lib/supabase/admin";

let client: OpenAI | null = null;

/** Shared OpenAI client (used by the OpenAI text and image providers when selected). */
export function openai(): OpenAI {
  if (client) return client;
  if (!config.openai.apiKey) throw new ConfigError("OPENAI_API_KEY is not configured.");
  client = new OpenAI({ apiKey: config.openai.apiKey, maxRetries: 3, timeout: 180_000 });
  return client;
}
