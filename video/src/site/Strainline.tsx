import React from "react";
import { Img, staticFile } from "remotion";

// "Strainline": a parody copy of Trainline for a private demo, like the brands in GTA or The Simpsons.
// The home page is rebuilt from Trainline's own page at 1620 px wide: every box, size and colour below
// was measured from the live page (getBoundingClientRect + computed styles), and the tokens are
// Trainline's Depot design system. The later pages are extrapolated from the same tokens.
// The font, photo and logo live in public/strainline/, which is gitignored: local only, never pushed.

export const T = {
  // Strainline's own brand colour: a cobalt blue, far from the app's jade and pink, so the two never read as one.
  mint: "#2f3fe0",
  mintDark: "#1c27a6",
  ink: "#192325",
  sub: "#3f4b4e",
  muted: "#5b6466",
  line: "#d0d4d5",
  field: "#f2f4f4",
  grey: "#e7ebeb",
  blue: "#2332c4",
  blueTint: "#f3f1fd",
  link: "#004ff9",
  bannerBg: "#ebf2ff",
  bannerLine: "#78a3ff",
  bannerInk: "#502e00",
  sky: "#ebf2ff",
  mintTint: "#eceeff",
  goodBg: "#eef0ff",
  goodLine: "#aab3fb",
  goodEdge: "#2f3fe0",
  goodInk: "#1c27a6",
  lner: "#ce132e",
  shadowFlying: "0px 4px 16px 0px rgba(25,35,37,.12), 0px 0px 4px 0px rgba(25,35,37,.12)",
  shadowLifting: "0px 2px 6px 0px rgba(25,35,37,.12), 0px 0px 4px 0px rgba(25,35,37,.12)",
  sys: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  tl: "TLCircular, -apple-system, BlinkMacSystemFont, sans-serif",
};

export const STRAINLINE_URL = "thestrainline.com";
export const STRAINLINE_TITLE = "Strainline: cheap train tickets, times & fares";

const abs = (x: number, y: number, w?: number, h?: number): React.CSSProperties => ({ position: "absolute", left: x, top: y, width: w, height: h });

export function StrainlineIcon({ size = 16, white }: { size?: number; white?: boolean }) {
  return <Img src={staticFile(`strainline/${white ? "icon-white" : "icon"}.svg`)} style={{ width: size * (28 / 22), height: size, display: "block" }} />;
}

export function StrainlineFavicon() {
  return (
    <div style={{ width: 16, height: 16, borderRadius: 3, background: T.mint, display: "grid", placeItems: "center" }}>
      <StrainlineIcon size={9} white />
    </div>
  );
}

// The wordmark: Trainline's heart-tick and its TL Circular Bold, one letter longer.
function Logo({ x, y }: { x: number; y: number }) {
  return (
    <div style={{ ...abs(x, y), display: "flex", alignItems: "center", gap: 5, height: 22 }}>
      <StrainlineIcon size={21} />
      <span style={{ fontFamily: T.tl, fontWeight: 700, fontSize: 27, letterSpacing: -0.6, color: T.mint, lineHeight: 1, marginTop: -3 }}>strainline</span>
    </div>
  );
}

function Banner() {
  return (
    <div style={{ ...abs(0, 0, 1620, 55), background: T.bannerBg, border: `1px solid ${T.bannerLine}`, boxSizing: "border-box", display: "grid", placeItems: "center", fontSize: 14, lineHeight: "21px", color: T.bannerInk }}>
      Winter tickets are here! Book ahead for your next slightly delayed getaway 🇬🇧
    </div>
  );
}

function Header() {
  const item = (label: string, x: number) => (
    <span key={label} style={{ ...abs(x, 77), fontSize: 14, lineHeight: "20px", fontWeight: 600, color: T.ink, whiteSpace: "nowrap" }}>{label}</span>
  );
  return (
    <div style={{ ...abs(0, 55, 1620, 64), background: "#fff" }}>
      <Logo x={48} y={21} />
      {/* Union flag + chevron */}
      <div style={{ ...abs(813, 19, 26, 26), borderRadius: 13, overflow: "hidden", background: "#012169" }}>
        <svg width="26" height="26" viewBox="0 0 60 60"><path d="M0 0L60 60M60 0L0 60" stroke="#fff" strokeWidth="12" /><path d="M0 0L60 60M60 0L0 60" stroke="#C8102E" strokeWidth="5" /><path d="M30 0V60M0 30H60" stroke="#fff" strokeWidth="18" /><path d="M30 0V60M0 30H60" stroke="#C8102E" strokeWidth="10" /></svg>
      </div>
      <svg style={abs(840, 26)} width="14" height="10" viewBox="0 0 14 10"><path d="M2 2.5l5 5 5-5" stroke={T.ink} strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
      <div style={{ position: "absolute", left: 0, top: -55 }}>
        {item("Railcards", 896)}{item("Business", 1003)}{item("Basket", 1107)}{item("My Bookings", 1197)}{item("Register", 1328)}
      </div>
      <svg style={abs(1422, 23)} width="20" height="18" viewBox="0 0 20 18"><path d="M1 2h18M1 9h18M1 16h18" stroke={T.ink} strokeWidth="2" strokeLinecap="round" /></svg>
      <div style={{ ...abs(1464, 12, 108, 40), borderRadius: 26, background: T.grey, display: "flex", alignItems: "center", gap: 8, padding: "0 6px 0 17px", boxSizing: "border-box" }}>
        <span style={{ fontSize: 14, fontWeight: 600, color: T.ink }}>Sign in</span>
        <svg width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="12" stroke={T.ink} strokeWidth="2" fill="none" /><circle cx="14" cy="11" r="4.2" stroke={T.ink} strokeWidth="2" fill="none" /><path d="M6.5 22.5c2-3.6 4.6-5 7.5-5s5.5 1.4 7.5 5" stroke={T.ink} strokeWidth="2" fill="none" /></svg>
      </div>
    </div>
  );
}

// A grey Depot input: 56 px tall, label at 16 px, value in the second column.
function Field({ x, y, w, h = 56, label, value, placeholder, radius = "4px", focus, caret }: { x: number; y: number; w: number; h?: number; label: string; value?: string; placeholder?: string; radius?: string; focus?: boolean; caret?: boolean }) {
  return (
    <div style={{ ...abs(x, y, w, h), background: focus ? "#fff" : T.field, borderRadius: radius, fontSize: 16, lineHeight: "24px", boxShadow: focus ? `inset 0 0 0 2px ${T.mint}` : undefined }}>
      <span style={{ ...abs(16, (h - 24) / 2), color: T.sub }}>{label}</span>
      <span style={{ ...abs(98, (h - 24) / 2), color: value ? T.ink : T.sub, fontWeight: value ? 600 : 400, whiteSpace: "nowrap" }}>
        {focus && !value ? "" : value ?? placeholder}
        {focus && <span style={{ display: "inline-block", width: 2, height: 20, marginLeft: 1, verticalAlign: "-4px", background: T.ink, opacity: caret ? 1 : 0 }} />}
      </span>
    </div>
  );
}

export type Search = { from?: string; to?: string; out?: string; who?: string; railcard?: string; focus?: "from" | "to"; caret?: boolean };

export const FILLED: Search = { from: "London Kings Cross", to: "York", out: "Sat 14 Dec • 09:00", who: "1 adult", railcard: "Disabled Persons Railcard" };

function SearchCard({ s }: { s: Search }) {
  return (
    <div style={{ ...abs(250, 151, 400, 493), background: "#fff", borderRadius: 8, boxShadow: T.shadowFlying }}>
      <div style={{ position: "absolute", left: -250, top: -151 }}>
        <div style={{ ...abs(274, 175, 352, 112), border: `1px solid ${T.line}`, borderRadius: 4, boxSizing: "border-box", overflow: "hidden" }}>
          <Field x={-1} y={-1} w={352} label="From" value={s.from} placeholder="City or station" radius="0" focus={s.focus === "from"} caret={s.caret} />
          <div style={{ ...abs(16, 55, 328, 1), background: T.line }} />
          <Field x={-1} y={55} w={352} label="To" value={s.to} placeholder="City or station" radius="0" focus={s.focus === "to"} caret={s.caret} />
        </div>
        {/* One-way / Return / Open Return */}
        <div style={{ ...abs(274, 303, 117, 37), background: T.blueTint, border: `1px solid ${T.blue}`, boxShadow: `${T.blue} 0 0 0 1px inset`, borderRadius: "8px 0 0 8px", boxSizing: "border-box", display: "grid", placeItems: "center", fontSize: 16, fontWeight: 600, color: T.blue }}>One-way</div>
        <div style={{ ...abs(391, 303, 117, 37), background: "#fff", border: `1px solid ${T.line}`, borderLeft: 0, boxSizing: "border-box", display: "grid", placeItems: "center", fontSize: 16, color: T.sub }}>Return</div>
        <div style={{ ...abs(508, 303, 118, 37), background: "#fff", border: `1px solid ${T.line}`, borderLeft: 0, borderRadius: "0 8px 8px 0", boxSizing: "border-box", display: "grid", placeItems: "center", fontSize: 16, color: T.sub }}>Open Return</div>
        <div style={{ ...abs(274, 356, 352, 56), border: `1px solid ${T.line}`, borderRadius: 4, boxSizing: "border-box", overflow: "hidden" }}>
          <Field x={-1} y={-1} w={352} label="Out" value={s.out ?? "Sat 14 Dec • 09:00"} />
        </div>
        <div style={{ ...abs(274, 428, 352, 64), background: T.field, border: `1px solid ${T.line}`, borderRadius: 4, boxSizing: "border-box" }}>
          <svg style={abs(19, 19)} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={T.ink} strokeWidth="1.6"><circle cx="14" cy="7" r="3.2" /><path d="M8.5 20v-3.5a5.5 5.5 0 0 1 11 0V20z" /><circle cx="7" cy="9.5" r="2.4" /><path d="M3.5 20v-2.5a3.5 3.5 0 0 1 4-3.4" /></svg>
          <div style={{ ...abs(97, 7), fontSize: 16, lineHeight: "24px", fontWeight: 600, color: T.ink }}>{s.who ?? "Add passenger"}</div>
          <div style={{ ...abs(97, 31), fontSize: 14, lineHeight: "20px", color: T.sub }}>{s.railcard ?? "Add railcards"}</div>
          <svg style={abs(304, 16)} width="32" height="32" viewBox="0 0 32 32"><path d="M13 10l6 6-6 6" stroke={T.ink} strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
        <div style={{ ...abs(274, 520, 24, 24), background: T.blue, borderRadius: 4, display: "grid", placeItems: "center" }}>
          <svg width="16" height="16" viewBox="0 0 16 16"><path d="M3 8.5l3.2 3.2L13 4.8" stroke="#fff" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
        <div style={{ ...abs(306, 508, 205), fontSize: 16, lineHeight: "24px", color: T.ink }}>Get up to 20% off naps with Genius</div>
        <div style={{ ...abs(527, 515, 99, 34), background: T.field, border: `1px solid ${T.line}`, borderRadius: 4, boxSizing: "border-box", display: "grid", placeItems: "center", fontSize: 14, color: T.ink }}>Snoozing.com</div>
        <div style={{ ...abs(274, 572, 352, 48), background: T.mint, borderRadius: 4, display: "grid", placeItems: "center", fontFamily: T.tl, fontWeight: 700, fontSize: 20, lineHeight: "28px", color: "#fff" }}>Find cheap-ish tickets</div>
      </div>
    </div>
  );
}

// The home page, 1620 × 782 inside the Chrome window.
export function HomePage({ search = {} }: { search?: Search }) {
  return (
    <div style={{ position: "absolute", inset: 0, background: "#fff", fontFamily: T.sys, overflow: "hidden" }}>
      <Banner />
      <Header />
      <Img src={staticFile("strainline/hero.jpg")} style={{ ...abs(0, 119, 1620, 557), objectFit: "cover", objectPosition: "50% 40%" }} />
      <SearchCard s={search} />
      <div style={{ ...abs(682, 468, 540), fontFamily: T.tl, fontWeight: 700, fontSize: 32, lineHeight: "40px", color: "#fff", textShadow: "0 1px 12px rgba(0,0,0,.25)" }}>
        Need help with delays, disruptions and mild despair? Find it now, only on Strainline.
      </div>
      <div style={{ ...abs(682, 620), fontSize: 16, lineHeight: "24px", color: "#fff", textDecoration: "underline" }}>Tell me more ↗</div>
      {/* The first promo below the fold, as on the live page */}
      <div style={{ ...abs(249, 708, 1122, 229), background: T.sky, borderRadius: 8 }}>
        <div style={{ ...abs(48, 32, 225, 165), overflow: "hidden", background: "#f3f0e1" }}>
          <Img src={staticFile("strainline/hero.jpg")} style={{ position: "absolute", width: 900, left: -330, top: -70, filter: "grayscale(1) contrast(1.2)", mixBlendMode: "multiply", opacity: 0.9 }} />
          <div style={{ position: "absolute", inset: 0, background: T.mint, mixBlendMode: "screen", opacity: 0.55 }} />
        </div>
        <div style={{ ...abs(305, 39), fontFamily: T.tl, fontWeight: 700, fontSize: 32, lineHeight: "40px", color: T.ink }}>Save 1/3* with a Season Ticket</div>
      </div>
    </div>
  );
}

// ——— Extrapolated pages (same tokens, same header) ———

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ position: "absolute", inset: 0, background: T.field, fontFamily: T.sys, overflow: "hidden", color: T.ink }}>
      <div style={{ ...abs(0, -55, 1620, 119) }}><Header /></div>
      <div style={{ ...abs(0, 64, 1620, 1), background: T.line }} />
      {children}
    </div>
  );
}

function OperatorBadge() {
  return <span style={{ display: "inline-flex", alignItems: "center", height: 20, padding: "0 6px", borderRadius: 3, background: T.lner, color: "#fff", fontSize: 11, fontWeight: 700, letterSpacing: 0.4 }}>LNER</span>;
}

function Journey({ dep, arr, meta, price, tag, selected, y }: { dep: string; arr: string; meta: string; price: string; tag?: string; selected?: boolean; y: number }) {
  return (
    <div style={{ ...abs(250, y, 760, 92), background: "#fff", borderRadius: 8, boxShadow: selected ? `inset 0 0 0 2px ${T.mint}, ${T.shadowLifting}` : T.shadowLifting }}>
      <div style={{ ...abs(24, 18), fontFamily: T.tl, fontWeight: 700, fontSize: 24, lineHeight: "32px" }}>{dep} <span style={{ color: T.muted, fontWeight: 400, fontFamily: T.sys, fontSize: 20 }}>→</span> {arr}</div>
      <div style={{ ...abs(24, 54), display: "flex", gap: 10, alignItems: "center", fontSize: 14, color: T.sub }}><OperatorBadge />{meta}</div>
      {tag && <div style={{ ...abs(216, 24), padding: "2px 8px", borderRadius: 4, background: T.mintTint, color: T.mintDark, fontSize: 13, fontWeight: 600 }}>{tag}</div>}
      <div style={{ ...abs(0, 20, 736), textAlign: "right", fontFamily: T.tl, fontWeight: 700, fontSize: 24, lineHeight: "32px", color: selected ? T.mintDark : T.ink }}>{price}</div>
      <div style={{ ...abs(0, 54, 736), textAlign: "right", fontSize: 13, color: T.muted }}>Advance Single</div>
    </div>
  );
}

function Row({ k, v, strong }: { k: React.ReactNode; v: string; strong?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: strong ? 20 : 16, lineHeight: strong ? "28px" : "24px", fontWeight: strong ? 700 : 400, fontFamily: strong ? T.tl : T.sys, color: strong ? T.ink : T.sub, marginTop: 10 }}>
      <span>{k}</span><span>{v}</span>
    </div>
  );
}

// Results with the 09:30 picked and Passenger Assist added in the basket.
export function ResultsPage({ selected = true, assist = true }: { selected?: boolean; assist?: boolean }) {
  const days = [["Fri 13 Dec", "£45.20"], ["Sat 14 Dec", "£41.60"], ["Sun 15 Dec", "£38.90"]];
  return (
    <Shell>
      <div style={{ ...abs(0, 65, 1620, 120), background: "#fff", borderBottom: `1px solid ${T.line}` }}>
        <div style={{ ...abs(250, 22), fontFamily: T.tl, fontWeight: 700, fontSize: 28, lineHeight: "36px" }}>London Kings Cross to York</div>
        <div style={{ ...abs(250, 62), fontSize: 16, color: T.sub }}>Out: Sat 14 Dec, leaving after 09:00 · 1 adult, Disabled Persons Railcard · <span style={{ color: T.link, textDecoration: "underline" }}>Change</span></div>
        {days.map(([d, p], i) => (
          <div key={d} style={{ ...abs(1010 + i * 120, 24, 112, 74), textAlign: "center", borderBottom: i === 1 ? `3px solid ${T.mint}` : "3px solid transparent", boxSizing: "border-box" }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: i === 1 ? T.ink : T.sub }}>{d}</div>
            <div style={{ fontSize: 14, color: i === 1 ? T.mintDark : T.muted, marginTop: 4 }}>from {p}</div>
          </div>
        ))}
      </div>
      <div style={{ ...abs(250, 210), fontSize: 14, color: T.sub }}>Prices include your railcard discount</div>
      <Journey y={240} dep="06:02" arr="11:57" meta="5h 55m · 4 changes, incl. 2 rail replacement buses" price="£39.99" tag="Cheapest (spiritually expensive)" />
      <Journey y={344} dep="09:30" arr="11:24" meta="1h 54m · Direct" price="£41.60" tag="Fastest" selected={selected} />
      <Journey y={448} dep="10:00" arr="11:58" meta="1h 58m · Direct" price="£48.30" />
      <Journey y={552} dep="10:30" arr="12:26" meta="1h 56m · Direct" price="£52.75" />
      <div style={{ ...abs(250, 664, 760, 44), border: `1px solid ${T.line}`, borderRadius: 4, background: "#fff", display: "grid", placeItems: "center", fontSize: 16, fontWeight: 600, boxSizing: "border-box" }}>Show later trains</div>
      <div style={{ ...abs(1034, 210, 336), background: "#fff", borderRadius: 8, boxShadow: T.shadowFlying, padding: "22px 24px 24px", boxSizing: "border-box" }}>
        <div style={{ fontFamily: T.tl, fontWeight: 700, fontSize: 20, lineHeight: "28px" }}>Your journey</div>
        <div style={{ fontSize: 14, color: T.sub, marginTop: 4 }}>Sat 14 Dec · 09:30 → 11:24 · Direct</div>
        <Row k="Advance Single" v="£62.10" />
        <Row k="Disabled Persons Railcard" v="−£20.50" />
        <div style={{ position: "relative", marginTop: 16, padding: "12px 14px 12px 48px", borderRadius: 4, background: assist ? T.goodBg : "#fff", borderLeft: `4px solid ${assist ? T.goodEdge : T.line}`, boxShadow: assist ? undefined : `inset 0 0 0 1px ${T.line}`, fontSize: 14, lineHeight: "20px", color: assist ? T.goodInk : T.sub }}>
          <div style={{ position: "absolute", left: 14, top: 13, width: 20, height: 20, borderRadius: 4, boxSizing: "border-box", background: assist ? T.mint : "#fff", border: assist ? 0 : `2px solid ${T.sub}`, display: "grid", placeItems: "center" }}>
            {assist && <svg width="14" height="14" viewBox="0 0 16 16"><path d="M3 8.5l3.2 3.2L13 4.8" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>}
          </div>
          <b style={{ color: assist ? T.goodInk : T.ink }}>{assist ? "Passenger Assist added" : "Add Passenger Assist"}</b><br />A ramp, and someone to meet you at King's Cross and York.
        </div>
        <div style={{ height: 1, background: T.line, margin: "18px 0 4px" }} />
        <Row k="Total" v="£41.60" strong />
        <div style={{ marginTop: 18, height: 48, borderRadius: 4, background: T.mint, display: "grid", placeItems: "center", fontFamily: T.tl, fontWeight: 700, fontSize: 20, color: "#fff" }}>Continue</div>
      </div>
    </Shell>
  );
}

// Booking confirmed.
export function ConfirmedPage() {
  return (
    <Shell>
      <div style={{ ...abs(0, 65, 1620, 150), background: T.mint }}>
        <div style={{ ...abs(250, 34, 44, 44), borderRadius: 22, background: "#fff", display: "grid", placeItems: "center" }}>
          <svg width="24" height="24" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" stroke={T.mint} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </div>
        <div style={{ ...abs(310, 30), fontFamily: T.tl, fontWeight: 700, fontSize: 32, lineHeight: "40px", color: "#fff" }}>You're going to York</div>
        <div style={{ ...abs(310, 76), fontSize: 16, color: "#fff", opacity: 0.92 }}>Booking confirmed. Your e-ticket is in My Bookings, and in your inbox.</div>
      </div>
      <div style={{ ...abs(250, 245, 760), background: "#fff", borderRadius: 8, boxShadow: T.shadowLifting, padding: "24px 28px", boxSizing: "border-box" }}>
        <div style={{ fontSize: 14, color: T.sub }}>Saturday 14 December · Advance Single</div>
        <div style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 10 }}>
          <div><div style={{ fontFamily: T.tl, fontWeight: 700, fontSize: 36, lineHeight: "44px" }}>09:30</div><div style={{ fontSize: 16, color: T.sub }}>London Kings Cross</div></div>
          <div style={{ flex: 1, height: 2, background: T.line, position: "relative", top: -12 }} />
          <OperatorBadge />
          <div style={{ flex: 1, height: 2, background: T.line, position: "relative", top: -12 }} />
          <div style={{ textAlign: "right" }}><div style={{ fontFamily: T.tl, fontWeight: 700, fontSize: 36, lineHeight: "44px" }}>11:24</div><div style={{ fontSize: 16, color: T.sub }}>York</div></div>
        </div>
        <div style={{ fontSize: 14, color: T.sub, marginTop: 14 }}>Direct, 1h 54m · Coach C, seat 12, wheelchair space</div>
        <div style={{ marginTop: 18, padding: "14px 16px", borderRadius: 4, background: T.goodBg, borderLeft: `4px solid ${T.goodEdge}`, fontSize: 15, lineHeight: "22px", color: T.goodInk }}>
          <b>Passenger Assist is booked</b><br />Staff will meet you at the King's Cross assistance point 20 minutes before the train, and at the door of coach C in York with a ramp. We've told the train you're coming.
        </div>
      </div>
      <div style={{ ...abs(1034, 245, 336), background: "#fff", borderRadius: 8, boxShadow: T.shadowLifting, padding: "22px 24px 24px", boxSizing: "border-box" }}>
        <Row k="Advance Single" v="£62.10" />
        <Row k="Disabled Persons Railcard" v="−£20.50" />
        <Row k="Booking fee" v="£0.00" />
        <div style={{ height: 1, background: T.line, margin: "16px 0 4px" }} />
        <Row k="Paid" v="£41.60" strong />
        <div style={{ marginTop: 18, height: 48, borderRadius: 4, border: `1px solid ${T.line}`, display: "grid", placeItems: "center", fontSize: 16, fontWeight: 600 }}>View e-ticket</div>
      </div>
      <div style={{ ...abs(250, 560), fontFamily: T.tl, fontWeight: 700, fontSize: 20, lineHeight: "28px" }}>What happens next</div>
      {[
        ["On the day", "Go to the assistance point by the King's Cross ticket office. No need to call ahead, it's all booked."],
        ["Arriving at York", "Someone will be at the door of coach C with a ramp when the train stops."],
        ["Change of plan?", "Change or cancel for free until 18:00 the day before. Passenger Assist moves with you."],
      ].map(([h, b], i) => (
        <div key={h} style={{ ...abs(250 + i * 378, 600, 362, 140), background: "#fff", borderRadius: 8, boxShadow: T.shadowLifting, padding: "18px 20px", boxSizing: "border-box" }}>
          <div style={{ fontSize: 16, fontWeight: 600 }}>{h}</div>
          <div style={{ fontSize: 14, lineHeight: "20px", color: T.sub, marginTop: 6 }}>{b}</div>
          <div style={{ fontSize: 14, color: T.link, textDecoration: "underline", marginTop: 8 }}>Find out more</div>
        </div>
      ))}
    </Shell>
  );
}
