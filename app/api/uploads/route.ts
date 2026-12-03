import { handle, HttpError, json } from "@/lib/http";
import { requireViewer } from "@/lib/security/identity";
import { after } from "next/server";
import { completeAnalysis, listUploads, saveUpload } from "@/lib/uploads/service";
import { releaseUsage, reserveUsage } from "@/lib/usage";
import { currentBrandRow } from "@/lib/views";

export const maxDuration = 60;

/** Upload one image (multipart field "file"). Stored privately and analysed by Gemini. */
export const POST = handle(async (req: Request) => {
  const viewer = await requireViewer();
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Attach an image file.");
  const usageId = await reserveUsage(viewer, "upload");
  try {
    const brand = await currentBrandRow(viewer);
    const upload = await saveUpload(viewer, (brand?.id as string) ?? null, file);
    // Gemini was slow: finish the analysis in the background; generation uses it once ready.
    if (!upload.analysis) after(() => completeAnalysis(upload.id, viewer.subject));
    return json({ upload });
  } catch (err) {
    await releaseUsage(usageId);
    throw err;
  }
});

/** The viewer's recent uploads (signed URLs). */
export const GET = handle(async () => {
  const viewer = await requireViewer();
  return json({ uploads: await listUploads(viewer) });
});
