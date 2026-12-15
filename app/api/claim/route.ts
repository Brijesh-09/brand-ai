import { claimGuestWork } from "@/lib/claim";
import { handle, json } from "@/lib/http";
import { getUser } from "@/lib/security/identity";
import { trackSignup } from "@/lib/track";

export const POST = handle(async () => {
  const user = await getUser();
  if (!user) return json({ claimed: false });
  await trackSignup(user);
  return json(await claimGuestWork(user.id));
});
