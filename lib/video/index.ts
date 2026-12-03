import "server-only";
import { composeReel, type ReelOptions, type ReelResult, type ReelScene } from "./motion";

export type { ReelScene, ReelResult } from "./motion";

/**
 * Video provider registry. "motion" renders reels locally from AI imagery + brand-typeset text
 * (free, exact text). AI video models (e.g. Veo, Runway, Kling) can be added here later and
 * selected with VIDEO_PROVIDER without touching the rest of the app.
 */
export interface VideoProvider {
  readonly name: string;
  renderReel(scenes: ReelScene[], opts?: ReelOptions): Promise<ReelResult>;
}

const providers: Record<string, () => VideoProvider> = {
  motion: () => ({ name: "motion", renderReel: composeReel }),
};

export function videoProvider(): VideoProvider {
  const name = (process.env.VIDEO_PROVIDER || "motion").toLowerCase();
  const make = providers[name];
  if (!make) throw new Error(`Unknown VIDEO_PROVIDER "${name}". Use one of: ${Object.keys(providers).join(", ")}.`);
  return make();
}
