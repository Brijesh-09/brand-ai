import { config, missingEnv } from "@/lib/config";
import { handle, json } from "@/lib/http";
import { peekViewer } from "@/lib/security/identity";
import { isAdmin } from "@/lib/track";
import { usageSummary } from "@/lib/usage";
import { stockEnabled, stockProviders } from "@/lib/design/stock";

export const GET = handle(async () => {
  const missing = missingEnv();
  const viewer = await peekViewer();
  const usage = viewer && !missing.includes("SUPABASE_SECRET_KEY") ? await usageSummary(viewer).catch(() => null) : null;
  return json({
    viewer: viewer ? { kind: viewer.kind, email: viewer.kind === "user" ? viewer.email : null } : { kind: "anonymous", email: null },
    usage,
    isAdmin: isAdmin(viewer),
    limits: { guestPosts: config.limits.guestPosts, guestConceptsPerRequest: config.limits.guestConceptsPerRequest },
    setup: { missing },
    features: { stock: stockEnabled(), stockProviders: stockProviders() },
  });
});
