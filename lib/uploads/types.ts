import { z } from "zod";
import { UPLOAD_ROLES, type UploadRole } from "@/lib/design/types";

/** Gemini's understanding of a user-uploaded image. */
export const UploadAnalysisSchema = z.object({
  description: z.string().describe("One sentence: what the image shows, specifically"),
  kind: z.enum(["product", "person", "place", "food", "logo", "graphic", "screenshot", "texture", "other"]),
  hasPeople: z.boolean(),
  hasText: z.boolean().describe("Visible words, labels or signage"),
  isCutout: z.boolean().describe("Isolated subject on a plain or transparent background"),
  focus: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).describe("Centre of the main subject, 0..1 from the top-left"),
  colors: z.array(z.string()).describe("2-4 dominant colours as hex"),
  mood: z.string(),
  styleNotes: z.string().describe("Photographic style: lighting, palette, texture, composition (usable as a style reference)"),
  suggestedRole: z.enum(["background", "subject", "style"]),
  quality: z.enum(["good", "ok", "poor"]),
});
export type UploadAnalysis = z.infer<typeof UploadAnalysisSchema>;

export const UploadRoleSchema = z.enum(UPLOAD_ROLES);

/** An upload attached to a generation, with the role the user chose. */
export type GenerationUpload = { id: string; role: UploadRole };

/** An upload as the design engine sees it. */
export type UploadAsset = {
  index: number;
  id: string;
  path: string;
  width: number;
  height: number;
  role: UploadRole;
  analysis: UploadAnalysis | null;
};

/** Effective role: "auto" is resolved from the analysis. */
export function effectiveRole(u: Pick<UploadAsset, "role" | "analysis">): Exclude<UploadRole, "auto"> {
  if (u.role !== "auto") return u.role;
  const a = u.analysis;
  if (!a) return "subject";
  if (["product", "person", "food", "logo", "graphic", "screenshot"].includes(a.kind) || a.isCutout) return "subject";
  if (a.kind === "texture") return "background";
  return a.suggestedRole === "style" ? "background" : a.suggestedRole;
}
