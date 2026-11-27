import { claimGuestWork } from "@/lib/claim";
import { handle, json } from "@/lib/http";
import { getUser } from "@/lib/security/identity";

export const POST = handle(async () => {
  const user = await getUser();
  if (!user) return json({ claimed: false });
  return json(await claimGuestWork(user.id));
});
