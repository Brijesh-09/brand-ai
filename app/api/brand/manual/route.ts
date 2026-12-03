import { z } from "zod";
import { GOAL_IDS } from "@/lib/goals";
import { profileFromManual } from "@/lib/ai/brand";
import { generateIdeas } from "@/lib/ai/ideas";
import { regionFromWebsite } from "@/lib/trends/calendar";
import { handle, json } from "@/lib/http";
import { ownerColumns, requireViewer } from "@/lib/security/identity";
import { normalizeWebsiteUrl } from "@/lib/security/url";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { reserveUsage } from "@/lib/usage";
import { brandView } from "@/lib/views";

export const maxDuration = 120;

const Body = z.object({
  businessName: z.string().trim().min(1).max(120),
  website: z.string().trim().max(2048).optional().nullable(),
  description: z.string().trim().min(10, "Tell us a little more about what you do.").max(1500),
  audience: z.string().trim().max(600).optional(),
  products: z.string().trim().max(1000).optional(),
  primaryColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).optional().or(z.literal("")),
  vibe: z.string().trim().max(300).optional(),
  goal: z.enum(GOAL_IDS).optional(),
});

export const POST = handle(async (req: Request) => {
  const body = Body.parse(await req.json());
  let website: string | null = null;
  if (body.website) {
    try {
      website = normalizeWebsiteUrl(body.website).toString();
    } catch {
      website = null;
    }
  }
  const viewer = await requireViewer();
  await reserveUsage(viewer, "scan");
  const profile = await profileFromManual({ ...body, website, primaryColor: body.primaryColor || undefined }, viewer.subject);
  const ideas = await generateIdeas(profile, [], viewer.subject, body.goal ?? null).catch(() => null);
  const { data, error } = await supabaseAdmin()
    .from("brands")
    .insert({ ...ownerColumns(viewer), website_url: website, source: "manual", status: "ready", profile, ideas, goal: body.goal ?? null, region: regionFromWebsite(website) })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return json({ brand: await brandView(data) });
});
