import { ImageResponse } from "next/og";

export const alt = "PhiCanvas: Instagram content that looks like your brand";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Social share card: the φ mark, the name and the promise, in the brand palette. */
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", background: "#FCFAF7", position: "relative", overflow: "hidden", fontFamily: "sans-serif" }}>
        <div style={{ position: "absolute", right: -160, top: -160, width: 620, height: 620, borderRadius: 9999, background: "#EE5D2B", opacity: 0.16 }} />
        <div style={{ position: "absolute", right: 90, bottom: -220, width: 460, height: 460, borderRadius: 9999, background: "#F08A4B", opacity: 0.14 }} />
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "72px 80px", width: "100%" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
            <svg width="76" height="76" viewBox="0 0 32 32">
              <rect width="32" height="32" rx="9" fill="#1A1511" />
              <circle cx="16" cy="16" r="7.2" fill="none" stroke="#EE5D2B" strokeWidth="3.2" />
              <rect x="14.6" y="5" width="2.8" height="22" rx="1.4" fill="#FCFAF7" />
            </svg>
            <div style={{ display: "flex", fontSize: 46, letterSpacing: -1.5, color: "#1A1511" }}>
              <span style={{ fontWeight: 700 }}>Phi</span>
              <span style={{ fontWeight: 400, opacity: 0.8 }}>Canvas</span>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", flexWrap: "wrap", fontSize: 76, fontWeight: 700, letterSpacing: -3, lineHeight: 1.04, color: "#1A1511", maxWidth: 900 }}>
              Instagram content that looks like&nbsp;<span style={{ color: "#EE5D2B" }}>your brand</span>
            </div>
            <div style={{ display: "flex", marginTop: 28, fontSize: 30, color: "#5C544C" }}>
              Enter your website. Get on-brand posts, carousels and stories in a minute.
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
