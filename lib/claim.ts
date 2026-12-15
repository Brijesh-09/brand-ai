import "server-only";
import { cookies } from "next/headers";
import { guestIdFromCookie } from "@/lib/security/identity";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Move a visitor's guest brand and posts into their account after sign-in. */
export async function claimGuestWork(userId: string, guestIdFromLink?: string | null) {
  const guestId = (await guestIdFromCookie()) ?? guestIdFromLink ?? null;
  if (!guestId) return { claimed: false, brands: 0, generations: 0 };
  const db = supabaseAdmin();
  const owner = { user_id: userId, guest_id: null };
  const [brands, gens] = await Promise.all([
    db.from("brands").update(owner).eq("guest_id", guestId).is("user_id", null).select("id"),
    db.from("generations").update(owner).eq("guest_id", guestId).is("user_id", null).select("id"),
  ]);
  await db.from("jobs").update(owner).eq("guest_id", guestId).is("user_id", null);
  await db.from("uploads").update(owner).eq("guest_id", guestId).is("user_id", null);
  // Same person, so their funnel steps count once (no-op until the events table exists).
  await db.from("events").update({ subject: `user:${userId}` }).eq("subject", `guest:${guestId}`);
  // Guest usage stays attributed to the guest id, so signing up repeatedly cannot reset free allowances.
  (await cookies()).delete("bs_guest");
  return { claimed: true, brands: brands.data?.length ?? 0, generations: gens.data?.length ?? 0 };
}
