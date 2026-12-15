import type { BrandProfile, ContentIdea } from "@/lib/schemas";

export type Me = {
  viewer: { kind: "user" | "guest" | "anonymous"; email: string | null };
  usage: {
    kind: "guest" | "user";
    posts: { used: number; limit: number; unit: "posts" | "generations"; period: string };
    regenerations: { used: number; limit: number } | null;
  } | null;
  /** The owner: can open /stats. */
  isAdmin?: boolean;
  limits: { guestPosts: number; guestConceptsPerRequest: number };
  setup: { missing: string[] };
  features?: { stock: boolean; stockProviders: string[] };
};

export type BrandView = {
  id: string;
  status: "scanning" | "ready" | "failed";
  approved: boolean;
  goal: string | null;
  source: "scan" | "manual";
  websiteUrl: string | null;
  profile: BrandProfile | null;
  ideas: ContentIdea[];
  logoSignedUrl: string | null;
  assets: { colorCandidates?: string[]; logoColors?: string[]; fontsDetected?: string[]; pages?: string[] } | null;
  photos: { url: string | null; description: string }[];
  photosAuthorized: boolean;
  updatedAt: string;
};

export type JobView = {
  id: string;
  kind: string;
  status: "queued" | "running" | "succeeded" | "failed";
  steps: { key: string; label: string; status: "pending" | "active" | "done" | "failed" }[];
  error: string | null;
  brandId: string | null;
  generationId: string | null;
};

export type TrendCardView = {
  id: string;
  kind: "seasonal" | "live" | "news";
  title: string;
  summary: string | null;
  category: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  date: string | null;
  endsOn: string | null;
  approximate: boolean;
  fetchedAt: string | null;
};

export type TrendsResponse = {
  region: string;
  regions: { code: string; label: string }[];
  picks: { trend: TrendCardView; idea: ContentIdea }[];
  generatedAt: string | null;
  liveConsidered: number;
  liveSources: string[];
  upcoming: (TrendCardView & { daysUntil: number; relevance: number })[];
  patterns: { id: string; name: string; category: string; summary: string; formats: string[]; hook: string }[];
  error: string | null;
};

export type UploadRole = "auto" | "background" | "subject" | "style";
export type UploadView = {
  id: string;
  url: string | null;
  width: number;
  height: number;
  analysis: { description: string; kind: string; suggestedRole: "background" | "subject" | "style"; hasPeople: boolean; quality: string } | null;
  createdAt: string;
};
