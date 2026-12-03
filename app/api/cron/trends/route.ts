import crypto from "node:crypto";
import { config } from "@/lib/config";
import { handle, HttpError, json } from "@/lib/http";
import { REGIONS } from "@/lib/trends/calendar";
import { refreshShared } from "@/lib/trends/ingest";

export const maxDuration = 120;

/**
 * Scheduled refresh of shared trend sources (seasonal calendar, trending searches per region,
 * configured RSS feeds). Call with "Authorization: Bearer <CRON_SECRET>" (e.g. Vercel Cron).
 * Brand-specific sources (industry news) refresh lazily when a brand opens Trending now.
 */
export const GET = handle(async (req: Request) => {
  const secret = config.trends.cronSecret;
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || given.length !== secret.length || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    throw new HttpError(401, "Unauthorized");
  }
  const results = await refreshShared(REGIONS.map((r) => r.code));
  return json({ ok: true, results });
});
