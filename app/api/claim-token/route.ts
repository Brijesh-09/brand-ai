import { handle, json } from "@/lib/http";
import { createClaimToken } from "@/lib/security/identity";

/** Signed, 7-day token for the email-link redirect so guest work can be claimed from any browser. */
export const GET = handle(async () => json({ token: await createClaimToken() }, { headers: { "cache-control": "no-store" } }));
