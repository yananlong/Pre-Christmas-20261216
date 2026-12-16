import React from "react";

// A Chrome window on the Mac: tab strip with traffic lights, toolbar with the address bar, then the page.
// The page box has a transform, so position: fixed inside it (the Wink Wink, Nudge Nudge overlay uses fixed layers)
// is pinned to the page, exactly like the real overlay is pinned to the browser viewport.

export const TAB_H = 42;
export const BAR_H = 46;

export function ChromeWindow({
  x, y, w, h, url, title, favicon, children, style,
}: {
  x: number; y: number; w: number; h: number; url: string; title: string; favicon?: React.ReactNode; children?: React.ReactNode; style?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        position: "absolute", left: x, top: y, width: w, height: h, borderRadius: 12, overflow: "hidden", background: "#fff",
        display: "flex", flexDirection: "column", fontFamily: "var(--sys)",
        boxShadow: "0 0 0 1px rgba(30,20,70,.28), 0 34px 90px rgba(48,32,110,.5), 0 10px 24px rgba(48,32,110,.28)", ...style,
      }}
    >
      {/* Tab strip */}
      <div style={{ height: TAB_H, background: "#DFE3E8", display: "flex", alignItems: "flex-end", padding: "0 12px", gap: 8, position: "relative" }}>
        <div style={{ display: "flex", gap: 9, alignSelf: "center", marginRight: 18, marginLeft: 6 }}>
          {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => <div key={c} style={{ width: 13, height: 13, borderRadius: 7, background: c, boxShadow: "inset 0 0 0 .5px rgba(0,0,0,.15)" }} />)}
        </div>
        <div style={{ height: 34, width: 250, background: "#fff", borderRadius: "10px 10px 0 0", display: "flex", alignItems: "center", gap: 9, padding: "0 14px", fontSize: 13.5, color: "#202124" }}>
          {favicon}
          <span style={{ flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</span>
          <span style={{ color: "#5f6368", fontSize: 15 }}>×</span>
        </div>
        <span style={{ color: "#5f6368", fontSize: 22, alignSelf: "center", marginLeft: 4 }}>+</span>
      </div>
      {/* Toolbar */}
      <div style={{ height: BAR_H, display: "flex", alignItems: "center", gap: 16, padding: "0 16px", borderBottom: "1px solid #E3E5E8" }}>
        <Glyph d="M15 6l-6 6 6 6" />
        <Glyph d="M9 6l6 6-6 6" faint />
        <Glyph d="M19 12a7 7 0 1 1-2.1-5M19 4v4h-4" />
        <div style={{ flex: 1, height: 32, borderRadius: 16, background: "#F1F3F4", display: "flex", alignItems: "center", gap: 10, padding: "0 14px", fontSize: 15, color: "#202124" }}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5f6368" strokeWidth="2.2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>
          <span>{url}</span>
        </div>
        <div style={{ width: 26, height: 26, borderRadius: 13, background: "#C9A27E" }} />
      </div>
      {/* Page */}
      <div style={{ position: "relative", flex: 1, overflow: "hidden", transform: "translateZ(0)" }}>{children}</div>
    </div>
  );
}

function Glyph({ d, faint }: { d: string; faint?: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={faint ? "#bdc1c6" : "#5f6368"} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  );
}
