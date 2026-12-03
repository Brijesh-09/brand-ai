import "server-only";
import { z } from "zod";
import type { CrawlResult } from "@/lib/crawl/crawl";
import { isGoogleFont } from "@/lib/render/fonts";
import type { BrandProfile } from "@/lib/schemas";
import { imagePart, structured, type InputPart } from "./llm";

const hex = z.string().describe("6-digit hex color, e.g. #1F3A5F");

const AnalysisSchema = z.object({
  businessName: z.string(),
  tagline: z.string().describe("Short brand tagline or value proposition, in their words where possible"),
  description: z.string().describe("2-3 sentence plain description of what the business does"),
  industry: z.string(),
  products: z.array(z.string()).describe("3-8 key products or services, each 'Name - short description'"),
  targetAudience: z.string(),
  positioning: z.string().describe("How the brand positions itself vs alternatives (premium, affordable, expert, playful...)"),
  customerProblems: z.array(z.string()).describe("3-6 problems, desires or interests of their customers"),
  personality: z.array(z.string()).describe("3-6 single-word personality traits"),
  voice: z.string().describe("Voice and tone guidance in one or two sentences"),
  visualStyle: z.string().describe("Overall visual identity: minimal, bold, warm, luxurious, techy..."),
  imageryStyle: z.string().describe("What their photography/illustration looks like, to guide image generation"),
  colors: z.object({
    primary: hex.describe("Main brand color (logo/buttons). Prefer saturated brand colors over pure black/white unless the brand is truly monochrome."),
    secondary: hex,
    accent: hex,
    background: hex.describe("Typical page background"),
    text: hex.describe("Typical body text color"),
  }),
  fonts: z.object({
    heading: z.string().describe("Google Fonts family to render headings with: the detected font if it is on Google Fonts, otherwise the closest Google Fonts match"),
    body: z.string().describe("Google Fonts family for body text, same rule"),
    detected: z.array(z.string()).describe("Font family names actually detected on the website"),
  }),
  photos: z
    .array(z.object({ index: z.number().int(), description: z.string().describe("What the photo shows, in 8-15 words"), usable: z.boolean().describe("True only for real, good-quality photos of the business's work, products, spaces or people that could be reused in its social posts. False for logos, icons, banners with text, screenshots, UI, collages, stock-looking filler or low quality.") }))
    .describe("One entry per attached website image, using its number as index"),
  logoLooksValid: z.boolean().describe("True ONLY if the attached candidate logo image shows this brand's name/wordmark or a distinctive brand mark. False for generic UI icons (search magnifier, cart, bag, menu, user, arrows), social icons, product photos or unrelated graphics."),
});

const SYSTEM = `You are a senior brand strategist and designer. You analyse a business website and produce an accurate, specific brand profile.
Rules:
- Use only facts supported by the website content. Do not invent products, prices, awards or claims.
- Be specific to this business. Avoid generic marketing filler.
- For colors, choose from the extracted candidates and logo colors whenever possible; weights show how prominent each was in the site's CSS.
- If text is not in English, still write the profile in English but keep the business's own product names.`;

export type PhotoNote = { index: number; description: string; usable: boolean };

export async function analyzeBrand(crawl: CrawlResult, user?: string): Promise<{ profile: BrandProfile; photos: PhotoNote[] }> {
  const pages = crawl.pages
    .map((p, i) => `### Page ${i + 1}: ${p.url}\nTitle: ${p.title}\nMeta: ${p.description}\nHeadings: ${p.headings.slice(0, 12).join(" | ")}\n${p.text.slice(0, i === 0 ? 6000 : 3000)}`)
    .join("\n\n")
    .slice(0, 22000);

  const facts = [
    `Website: ${crawl.finalUrl}`,
    crawl.siteName ? `Declared site name: ${crawl.siteName}` : null,
    `CSS color candidates (hex:weight:sources): ${crawl.colorCandidates.map((c) => `${c.hex}:${c.weight}:${c.sources.join("/")}`).join(", ") || "none found"}`,
    `Logo dominant colors: ${crawl.logoColors.join(", ") || "unknown"}`,
    `Font candidates (family:weight): ${crawl.fontCandidates.map((f) => `${f.family}:${f.weight}`).join(", ") || "none found"}`,
    `Google Fonts loaded by the site: ${crawl.googleFonts.join(", ") || "none"}`,
  ]
    .filter(Boolean)
    .join("\n");

  const input: InputPart[] = [{ type: "input_text", text: `${facts}\n\n${pages}` }];
  if (crawl.logo) {
    input.push({ type: "input_text", text: "Candidate logo image:" }, imagePart(crawl.logo.png, "image/png"));
  }
  crawl.images.slice(0, 6).forEach((img, i) => {
    input.push({ type: "input_text", text: `Website image ${i + 1}${img.alt ? ` (alt: ${img.alt})` : ""}:` }, imagePart(img.jpeg));
  });

  const result = await structured({
    schema: AnalysisSchema,
    name: "brand_profile",
    system: SYSTEM,
    input,
    effort: "low",
    user,
  });

  const fonts = await verifyFonts(result.fonts.heading, result.fonts.body);
  const { logoLooksValid, photos, ...rest } = result;
  // The logo (if any) was attached before the photos, so photo numbering starts at 1 in the prompt.
  const photoNotes = photos.filter((p) => p.index >= 1 && p.index <= crawl.images.length).map((p) => ({ ...p, index: p.index - 1 }));
  return {
    profile: normalizeProfile({
      ...rest,
      fonts: { ...fonts, detected: result.fonts.detected.slice(0, 6) },
      logoUrl: logoLooksValid ? "pending" : null,
      website: crawl.finalUrl,
    }),
    photos: photoNotes,
  };
}

async function verifyFonts(heading: string, body: string) {
  const [h, b] = await Promise.all([isGoogleFont(heading).catch(() => false), isGoogleFont(body).catch(() => false)]);
  return { heading: h ? heading : "Inter", body: b ? body : "Inter" };
}

const ManualSchema = AnalysisSchema.omit({ logoLooksValid: true, photos: true });

/** Build a full profile from details the user typed in (used when scanning fails). */
export async function profileFromManual(input: {
  businessName: string;
  website?: string | null;
  description: string;
  audience?: string;
  products?: string;
  primaryColor?: string;
  vibe?: string;
}, user?: string): Promise<BrandProfile> {
  const result = await structured({
    schema: ManualSchema,
    name: "brand_profile",
    system: `${SYSTEM}\nThe user typed these details themselves; expand them into a full profile without contradicting them.`,
    input: JSON.stringify(input),
    tier: "fast",
    user,
  });
  const fonts = await verifyFonts(result.fonts.heading, result.fonts.body);
  const profile = normalizeProfile({
    ...result,
    fonts: { ...fonts, detected: [] },
    logoUrl: null,
    website: input.website ?? null,
  });
  if (input.primaryColor && /^#[0-9a-f]{6}$/i.test(input.primaryColor)) profile.colors.primary = input.primaryColor;
  return profile;
}

function fixHex(h: string, fallback: string) {
  const m = h?.trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m) return fallback;
  const v = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return `#${v.toUpperCase()}`;
}

export function normalizeProfile(p: BrandProfile): BrandProfile {
  return {
    ...p,
    products: p.products.slice(0, 12),
    customerProblems: p.customerProblems.slice(0, 8),
    personality: p.personality.slice(0, 8),
    colors: {
      primary: fixHex(p.colors.primary, "#1F2937"),
      secondary: fixHex(p.colors.secondary, "#6B7280"),
      accent: fixHex(p.colors.accent, "#F59E0B"),
      background: fixHex(p.colors.background, "#FFFFFF"),
      text: fixHex(p.colors.text, "#111827"),
    },
  };
}
