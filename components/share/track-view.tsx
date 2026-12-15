"use client";

import { useEffect } from "react";

/** Where this visit came from: a campaign tag, else the site that linked here. */
function visitSource() {
  const q = new URLSearchParams(window.location.search);
  const tag = q.get("utm_source") || q.get("ref");
  if (tag) return tag;
  try {
    const from = document.referrer ? new URL(document.referrer) : null;
    if (from && from.host !== window.location.host) return from.hostname.replace(/^www\./, "");
  } catch {
    // Unreadable referrer: count it as direct.
  }
  return "";
}

/** Reports a page view once per tab session. Sets no cookies. */
export function TrackView({ name, shareId }: { name: "visit" | "share_view"; shareId?: string }) {
  useEffect(() => {
    const key = `seen:${name}:${shareId ?? ""}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Storage blocked: the server still counts each visitor once a day.
    }
    const source = visitSource() || (name === "share_view" ? "shared-post" : "");
    void fetch("/api/track", {
      method: "POST",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, shareId, source }),
    }).catch(() => {});
  }, [name, shareId]);
  return null;
}
