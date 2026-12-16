import React from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";

// The Mac: a soft light wallpaper drawn in code, after the user's reference (a mauve-lavender glow fading
// to near-white), mixed with a warm peach so it isn't all one hue. Gradients interpolate in OKLCH so they
// stay smooth, and a layer of grain on top breaks up any banding the video encoder would add.
// The menu bar uses dark text, as macOS does on a light wallpaper.

const grain = `data:image/svg+xml;utf8,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='360' height='360'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`,
)}`;

export const WALL = {
  base: "oklch(0.975 0.006 330)",
  layers: [
    // Mauve-lavender glow from the right edge, like the reference.
    "radial-gradient(ellipse 75% 115% at 100% 52% in oklch, oklch(0.76 0.07 325) 0%, oklch(0.83 0.05 322 / .8) 35%, oklch(0.95 0.015 320 / 0) 100%)",
    // Warm peach rising from the bottom-left corner.
    "radial-gradient(ellipse 70% 95% at 0% 100% in oklch, oklch(0.85 0.075 52) 0%, oklch(0.9 0.05 45 / .7) 35%, oklch(0.96 0.015 40 / 0) 100%)",
    // Soft lilac from the top-left so the top edge isn't bare white.
    "radial-gradient(ellipse 55% 60% at 8% 0% in oklch, oklch(0.88 0.04 300 / .9) 0%, oklch(0.96 0.01 300 / 0) 100%)",
    // A faint rose bridge low in the middle where the two meet.
    "radial-gradient(ellipse 45% 40% at 50% 100% in oklch, oklch(0.87 0.05 10 / .7) 0%, oklch(0.95 0.015 10 / 0) 100%)",
  ],
};

export function Wallpaper({ blur = 0, scale = 1 }: { blur?: number; scale?: number }) {
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: WALL.base }}>
      <AbsoluteFill style={{ backgroundImage: WALL.layers.join(", "), filter: blur ? `blur(${blur}px)` : undefined, transform: `scale(${scale})` }} />
      <AbsoluteFill style={{ backgroundImage: `url("${grain}")`, opacity: 0.16, mixBlendMode: "soft-light" }} />
      <AbsoluteFill style={{ backgroundImage: `url("${grain}")`, backgroundPosition: "120px 70px", opacity: 0.035 }} />
    </AbsoluteFill>
  );
}

const INK = "#1d1d1f";

const MENUS: Record<string, string[]> = {
  Chrome: ["File", "Edit", "View", "History", "Bookmarks", "Profiles", "Tab", "Window", "Help"],
  Messages: ["File", "Edit", "View", "Conversations", "Window", "Help"],
  Finder: ["File", "Edit", "View", "Go", "Window", "Help"],
  Stickies: ["File", "Edit", "Font", "Note", "Arrange", "Window", "Help"],
};

export function MenuBar({ app = "Chrome", time = "Sat 14 Dec  09:41" }: { app?: string; time?: string }) {
  return (
    <div
      style={{
        position: "absolute", left: 0, top: 0, right: 0, height: 36, display: "flex", alignItems: "center", gap: 24,
        padding: "0 22px", color: INK, fontFamily: "var(--sys)", fontSize: 15, fontWeight: 500, letterSpacing: 0,
        background: "rgba(255,255,255,.22)", backdropFilter: "blur(24px)",
      }}
    >
      <svg width="16" height="19" viewBox="0 0 22 26" fill={INK} style={{ marginRight: 2 }}>
        <path d="M18.1 13.9c0-2.9 2.3-4.2 2.4-4.3-1.3-1.9-3.4-2.2-4.1-2.2-1.7-.2-3.4 1-4.3 1s-2.2-1-3.7-1c-1.9 0-3.6 1.1-4.6 2.8-2 3.4-.5 8.4 1.4 11.2 1 1.4 2.1 2.9 3.5 2.8 1.4-.1 1.9-.9 3.6-.9s2.1.9 3.6.9c1.5 0 2.4-1.4 3.3-2.7 1.1-1.5 1.5-3 1.5-3.1 0 0-2.6-1-2.6-4.5zM15.4 5.4c.8-.9 1.3-2.2 1.2-3.4-1.1 0-2.5.7-3.3 1.7-.7.8-1.4 2.1-1.2 3.3 1.3.1 2.5-.6 3.3-1.6z" />
      </svg>
      <span style={{ fontWeight: 700 }}>{app}</span>
      {(MENUS[app] ?? MENUS.Finder).map((m) => <span key={m} style={{ opacity: 0.95 }}>{m}</span>)}
      <div style={{ flex: 1 }} />
      <StatusIcons />
      <span style={{ whiteSpace: "pre" }}>{time}</span>
      {/* The notch */}
      <div style={{ position: "absolute", left: "50%", top: 0, width: 220, height: 36, marginLeft: -110, background: "#000", borderRadius: "0 0 14px 14px" }} />
    </div>
  );
}

function StatusIcons() {
  const s = { stroke: INK, strokeWidth: 1.8, fill: "none", strokeLinecap: "round" as const };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
      <svg width="28" height="14" viewBox="0 0 28 14"><rect x="1" y="1" width="23" height="12" rx="3.5" {...s} strokeWidth={1.3} opacity={0.9} /><rect x="3" y="3" width="17" height="8" rx="2" fill={INK} /><path d="M26 5v4" {...s} /></svg>
      <svg width="20" height="15" viewBox="0 0 20 15"><path d="M2 5.5a11.5 11.5 0 0 1 16 0" {...s} /><path d="M5 8.6a7 7 0 0 1 10 0" {...s} /><circle cx="10" cy="12.2" r="1.6" fill={INK} /></svg>
      <svg width="17" height="17" viewBox="0 0 17 17"><circle cx="7" cy="7" r="5.2" {...s} /><path d="M11 11l4.5 4.5" {...s} /></svg>
      <svg width="20" height="16" viewBox="0 0 20 16"><rect x="1" y="1.5" width="18" height="5.5" rx="2.75" {...s} strokeWidth={1.4} /><circle cx="15.5" cy="4.25" r="1.6" fill={INK} /><rect x="1" y="9" width="18" height="5.5" rx="2.75" {...s} strokeWidth={1.4} /><circle cx="4.5" cy="11.75" r="1.6" fill={INK} /></svg>
    </div>
  );
}

// The real macOS icons, rendered from the installed apps (NSWorkspace), so the Dock is one-to-one Apple.
export function AppIcon({ id, size }: { id: string; size: number }) {
  return <Img src={staticFile(`dock/${id}.png`)} style={{ width: size, height: size, display: "block" }} />;
}

const APPS = ["finder", "messages", "chrome", "stickies", "settings"];
// Centre of each Dock icon on the 1920 × 1080 screen, for things that fly in and out of the Dock.
export const DOCK_ICON = (id: string): [number, number] => [800 + 80 * APPS.indexOf(id), 1021];

export function Dock({ running = ["finder", "chrome"], badge }: { running?: string[]; badge?: string }) {
  return (
    <div
      style={{
        position: "absolute", left: "50%", bottom: 12, transform: "translateX(-50%)", display: "flex", gap: 10, padding: "9px 12px 12px",
        borderRadius: 26, background: "rgba(255,255,255,.17)", border: "1px solid rgba(255,255,255,.3)",
        backdropFilter: "blur(30px) saturate(1.4)", boxShadow: "0 12px 34px rgba(48,32,110,.28)",
      }}
    >
      {APPS.map((id) => (
        <div key={id} style={{ position: "relative", width: 70, height: 70 }}>
          <AppIcon id={id} size={70} />
          {badge && id === "messages" && (
            <div style={{ position: "absolute", right: -4, top: -4, minWidth: 24, height: 24, borderRadius: 12, background: "#FF3B30", color: "#fff", fontFamily: "var(--sys)", fontSize: 14, fontWeight: 600, display: "grid", placeItems: "center", padding: "0 6px" }}>{badge}</div>
          )}
          {running.includes(id) && <div style={{ position: "absolute", left: "50%", bottom: -8, width: 5, height: 5, marginLeft: -2.5, borderRadius: 3, background: "rgba(255,255,255,.85)" }} />}
        </div>
      ))}
    </div>
  );
}
