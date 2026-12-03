/** Who owns a row. Pure helpers (no request APIs), usable from routes and background jobs. */
export type Owner = { kind: "user"; userId: string } | { kind: "guest"; guestId: string };

export function ownerFilter(viewer: Owner): { column: "user_id" | "guest_id"; value: string } {
  return viewer.kind === "user" ? { column: "user_id", value: viewer.userId } : { column: "guest_id", value: viewer.guestId };
}

export function ownerColumns(viewer: Owner) {
  return viewer.kind === "user" ? { user_id: viewer.userId, guest_id: null } : { user_id: null, guest_id: viewer.guestId };
}
