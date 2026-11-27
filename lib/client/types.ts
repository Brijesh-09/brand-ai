import type { BrandProfile, ContentIdea } from "@/lib/schemas";

export type Me = {
  viewer: { kind: "user" | "guest" | "anonymous"; email: string | null };
  usage: {
    kind: "guest" | "user";
    posts: { used: number; limit: number; unit: "posts" | "generations"; period: string };
    regenerations: { used: number; limit: number } | null;
  } | null;
  limits: { guestPosts: number; guestConceptsPerRequest: number };
  setup: { missing: string[] };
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
