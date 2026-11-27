import "server-only";
import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { createClient } from "@/app/utils/supabase/server";
import { config } from "@/lib/config";

export type Viewer =
  | { kind: "user"; userId: string; email: string | null; subject: string; ipHash: string | null }
  | { kind: "guest"; guestId: string; subject: string; ipHash: string | null };

const GUEST_COOKIE = "bs_guest";

function secret() {
  const s = config.security.guestSecret;
  if (!s) throw new Error("GUEST_TOKEN_SECRET is not configured.");
  return s;
}

function sign(value: string) {
  return crypto.createHmac("sha256", secret()).update(value).digest("base64url");
}

function verifyGuestToken(token: string | undefined): string | null {
  if (!token) return null;
  const [id, sig] = token.split(".");
  if (!id || !sig || !/^[a-zA-Z0-9_-]{16,64}$/.test(id)) return null;
  const expected = sign(id);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return id;
}

export async function clientIpHash(): Promise<string | null> {
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip")?.trim() ||
    h.get("cf-connecting-ip")?.trim() ||
    null;
  if (!ip) return null;
  return crypto.createHmac("sha256", secret()).update(`ip:${ip}`).digest("hex").slice(0, 40);
}

/** The authenticated user, or null. Verifies the session with Supabase Auth. */
export async function getUser() {
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    return data.user ?? null;
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}

/** Read-only viewer resolution (does not create a guest id). */
export async function peekViewer(): Promise<Viewer | null> {
  await connection(); // always request-time: never prerender viewer-specific responses
  const ipHash = await clientIpHash().catch(() => null);
  const user = await getUser();
  if (user) return { kind: "user", userId: user.id, email: user.email ?? null, subject: `user:${user.id}`, ipHash };
  const jar = await cookies();
  const guestId = verifyGuestToken(jar.get(GUEST_COOKIE)?.value);
  if (!guestId) return null;
  return { kind: "guest", guestId, subject: `guest:${guestId}`, ipHash };
}

/** Viewer for mutations. Issues a signed guest id cookie when the visitor has none. Route handlers only. */
export async function requireViewer(): Promise<Viewer> {
  const existing = await peekViewer();
  if (existing) return existing;
  const guestId = crypto.randomBytes(18).toString("base64url");
  const jar = await cookies();
  jar.set(GUEST_COOKIE, `${guestId}.${sign(guestId)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 180,
  });
  return { kind: "guest", guestId, subject: `guest:${guestId}`, ipHash: await clientIpHash().catch(() => null) };
}

const CLAIM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Short-lived, purpose-bound token that lets a confirmation/magic link claim this guest's work
 * even when the link is opened in a different browser (where the guest cookie doesn't exist).
 */
export async function createClaimToken(): Promise<string | null> {
  const guestId = await guestIdFromCookie();
  if (!guestId) return null;
  const exp = Date.now() + CLAIM_TTL_MS;
  return `${guestId}.${exp}.${sign(`claim:${guestId}:${exp}`)}`;
}

export function verifyClaimToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const [guestId, expRaw, sig] = token.split(".");
  const exp = Number(expRaw);
  if (!guestId || !sig || !/^[a-zA-Z0-9_-]{16,64}$/.test(guestId) || !Number.isFinite(exp) || exp < Date.now()) return null;
  const expected = Buffer.from(sign(`claim:${guestId}:${exp}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  return guestId;
}

/** Guest id from the cookie, ignoring any logged-in session (used when claiming guest work). */
export async function guestIdFromCookie(): Promise<string | null> {
  const jar = await cookies();
  return verifyGuestToken(jar.get(GUEST_COOKIE)?.value);
}

/** Column filter that scopes a query to the viewer's own rows. */
export function ownerFilter(viewer: Viewer): { column: "user_id" | "guest_id"; value: string } {
  return viewer.kind === "user"
    ? { column: "user_id", value: viewer.userId }
    : { column: "guest_id", value: viewer.guestId };
}

export function ownerColumns(viewer: Viewer) {
  return viewer.kind === "user"
    ? { user_id: viewer.userId, guest_id: null }
    : { user_id: null, guest_id: viewer.guestId };
}
