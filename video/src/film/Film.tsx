import React from "react";
import { AbsoluteFill, Audio, Easing, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import "glance-overlay/overlay.css";
import { GazeGrid } from "glance-overlay/components/GazeGrid.jsx";
// @ts-ignore plain JS from the extension
import { confirmTiles } from "glance-overlay/layouts.js";
import { DOCK_ICON, Dock, MenuBar, Wallpaper } from "../mac/Desktop";
import { ChromeWindow } from "../mac/ChromeWindow";
import { GlanceMark } from "../mac/icons";
import {
  ConfirmedPage, FILLED, HomePage,
  ResultsPage, STRAINLINE_TITLE, STRAINLINE_URL, StrainlineFavicon, T,
} from "../site/Strainline";

// The launch film (v4). One continuous take on the Mac, paced like the PassingBy advert:
// - Chrome stays open. A Stickies note pops out of the Dock and someone types one short line on it, as a
//   screen recording would show it (caret, uneven rhythm, select-and-retype), then it drops back in.
// - The camera is the eye: it snaps from point to point in a few frames, rests there to take it in, and snaps on.
//   No slow glides. It is back on the whole screen before the eyes close.
// - The opening shows how much a mouse does: a pointer clicks fast through the site.
// - When Wink Wink, Nudge Nudge clicks and types, the parts of the page lift out of it and the agent cursor works through them.
// - the app's eye rides along at the bottom as a dark pill: it blinks when the person blinks and looks where they look.

const WIN = { x: 150, y: 62, w: 1620, h: 870 };
const PAGE = { x: 150, y: 150, w: 1620, h: 782 };
const scr = (x: number, y: number): [number, number] => [PAGE.x + x, PAGE.y + y];

function cells(cols: number, rows: number) {
  const cw = (PAGE.w - 24 - 10 * (cols - 1)) / cols, chh = (PAGE.h - 24 - 10 * (rows - 1)) / rows;
  return Array.from({ length: cols * rows }, (_, i) => [PAGE.x + 12 + (i % cols) * (cw + 10) + cw / 2, PAGE.y + 12 + Math.floor(i / cols) * (chh + 10) + chh / 2]);
}
const QUAD = cells(2, 2), PAIR = cells(2, 1);

const ACTIONS = [
  { title: "Book a train", detail: "Search, pick a journey and pay" },
  { title: "Station help", detail: "Book a ramp and someone to meet you" },
  { title: "My tickets", detail: "Two journeys coming up" },
  { title: "Railcards", detail: "Your Disabled Persons Railcard" },
];
const CONFIRM = confirmTiles(2, 1, "Book the 09:30 to York for £41.60, with station help?");

// ——— Helpers ———
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ramp = (f: number, a: number, b: number) => clamp((f - a) / (b - a), 0, 1);
const ease = Easing.inOut(Easing.cubic);
const inRange = (f: number, a: number, b: number) => f >= a && f < b;
const rnd = (i: number, s: number) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };

// ——— Typing, as a person types: about 30 letters a second, quicker inside words, a beat after some spaces ———
function typeTimes(text: string, start: number, seed: number) {
  const out: number[] = [];
  let t = start;
  for (let i = 0; i < text.length; i++) {
    t += 0.4 + rnd(i, seed) * 0.5 + (text[i - 1] === " " ? rnd(i + 99, seed) * 1.0 : 0);
    out.push(t);
  }
  return out;
}

// ——— Timeline (frames at 30 fps), built in order ———
type Line = { text: string; at: number; times: number[] };
type Note = { open: number; close: number; lines: Line[] };
const POP = 6, CARET_WAIT = 3, HOLD = 20, SELECT = 8, CLOSE = 7;
const F = (() => {
  let t = 4;
  const notes: Note[] = [];
  const note = (texts: string[], hold = HOLD) => {
    const open = t;
    let at = Math.round(open + POP + CARET_WAIT);
    const lines = texts.map((text, k) => {
      if (k > 0) at += SELECT;
      const times = typeTimes(text, at, open + k);
      const l = { text, at, times };
      at = Math.round(times[times.length - 1] + hold);
      return l;
    });
    const n = { open, close: at, lines };
    notes.push(n);
    t = at + CLOSE;
    return n;
  };
  note(["Modern websites are built for a mouse."]);
  // A mouse, clicking fast through the site.
  const clicks0 = t + 8, CLICK = 10;
  const clicks = Array.from({ length: 8 }, (_, k) => clicks0 + k * CLICK);
  const clicksEnd = clicks[7] + 12;
  t = clicksEnd + 8;
  // Sources: WHO spinal cord injury fact sheet (over 15 million people); stroke, ALS and MS often take hand function too.
  // One note, retyped line by line (select all, type over). A note only closes when Chrome has something to show next.
  note([
    "Over 15 million people live with a spinal cord injury.", "Millions more with stroke, ALS or MS.", "For many, the web is out of reach.",
    "With Wink Wink, Nudge Nudge, you can use any website with only your eyes.", "Set it up once: follow the dot.",
  ]);
  const hops = Array.from({ length: 5 }, (_, k) => t + 6 + k * 10);
  const calEnd = hops[4] + 12;
  t = calEnd + 6;
  note(["Blink twice to open it."]);
  const blink1 = t + 4, blink2 = t + 12, open1 = t + 22;
  t = open1 + 10;
  note(["Look at what you want."]);
  const g0 = t + 6, tour: [number, number][] = [[1, g0], [3, g0 + 19], [2, g0 + 38], [0, g0 + 57]];
  const back1 = g0 + 80;
  t = back1 + 10;
  note(["A long blink picks it."]);
  const close1 = t + 4, flash1 = close1 + 28, hide1 = flash1 + 38;
  t = hide1 + 2;
  note(["Wink Wink, Nudge Nudge clicks and types for you."]);
  // the app's cursor works through the real page; the camera rides on it.
  const a0 = t + 4;
  const ag = { from: a0 + 12, to: a0 + 36, who: a0 + 52, find: a0 + 68, train: a0 + 90, assist: a0 + 108, cont: a0 + 126 };
  const agentEnd = ag.cont + 16;
  t = agentEnd + 10;
  note(["You stay in control."]);
  // Yes / No: the eye goes to No, then Yes. No second pick; the booking going through shows the answer.
  const open5 = t + 2, look5no = open5 + 22, look5yes = look5no + 20, back5 = look5yes + 14, hide5 = look5yes + 24;
  const confirmed = hide5 + 8, push6 = confirmed + 4, back6 = push6 + 44;
  t = back6 + 10;
  const last = note(["No hands. No voice. Just a glance."], 24);
  const cut = last.close, end = cut + 62;
  return {
    notes, clicks, clicksEnd, hops, calEnd, blink1, blink2, open1, tour, back1, close1, flash1, hide1,
    a0, ag, agentEnd, open5, look5no, look5yes, back5, hide5, confirmed, push6, back6, cut, end,
  };
})();
export const FILM_FRAMES = F.end;

// ——— Typing sounds on the note. The letters come about one a frame, too fast to give each one a key, so the keys follow
// the rhythm instead: one at the start of each word (a little louder) and one at each syllable inside it, never two within
// 3 frames. Every key still lands on a frame where a letter appears. ⌘A plays when the old line is selected. ———
const VOWEL = /[aeiouy]/i, LETTER = /[a-z]/i;
const KEY_SFX: [number, string, number][] = (() => {
  const out: [number, string, number][] = [];
  F.notes.forEach((n, ni) => n.lines.forEach((l, li) => {
    if (li > 0) { const s = l.at - SELECT; out.push([s - 2, "sfx/key-3.wav", 0.4], [s, "sfx/key-5.wav", 0.55]); }
    const tx = l.text;
    let last = -99;
    for (let i = 0; i < tx.length; i++) {
      if (tx[i] === " ") continue;
      const wordStart = i === 0 || tx[i - 1] === " ";
      // A syllable starts at a consonant followed by a vowel, or at a vowel after a consonant cluster's end.
      const syllable = !wordStart && LETTER.test(tx[i]) && !VOWEL.test(tx[i]) && VOWEL.test(tx[i + 1] ?? "") && i - 1 > 0 && tx[i - 2] !== " ";
      if (!wordStart && !syllable) continue;
      const fr = Math.ceil(l.times[i]);
      if (fr - last < (wordStart ? 2 : 3)) continue;
      last = fr;
      out.push([fr, `sfx/key-${1 + Math.floor(rnd(i, ni * 7 + li) * 6)}.wav`, (wordStart ? 0.62 : 0.45) + 0.2 * rnd(i + 50, ni)]);
    }
  }));
  return out;
})();
const LAND = 2;

// ——— The mouse at the start: what it clicks, in page coordinates [x, y, w, h], and the point it clicks ———
const TARGETS: { box: [number, number, number, number]; at: [number, number]; kind: "field" | "toggle" | "check" | "button" | "link" }[] = [
  { box: [886, 74, 82, 26], at: [926, 87], kind: "link" },        // Railcards
  { box: [274, 175, 352, 56], at: [470, 203], kind: "field" },    // From
  { box: [391, 303, 117, 37], at: [449, 321], kind: "toggle" },   // Return
  { box: [274, 356, 352, 56], at: [470, 384], kind: "field" },    // Out
  { box: [274, 428, 352, 64], at: [500, 460], kind: "field" },    // Add passenger
  { box: [274, 520, 24, 24], at: [286, 532], kind: "check" },     // the Genius checkbox
  { box: [274, 572, 352, 48], at: [450, 596], kind: "button" },   // Find cheap-ish tickets
  { box: [682, 618, 104, 26], at: [732, 632], kind: "link" },     // Tell me more
];
function mouseAt(f: number) {
  let [x, y] = scr(1180, 520);
  let k = -1;
  for (let i = 0; i < F.clicks.length; i++) {
    const t = F.clicks[i], a = t - 7;
    if (f < a) break;
    const p = Easing.out(Easing.cubic)(ramp(f, a, t));
    const [tx, ty] = scr(...TARGETS[i].at);
    x += (tx - x) * p; y += (ty - y) * p;
    if (f >= t) k = i;
  }
  return { x, y, k };
}

// ——— Calibration dot: centre, then the four corners (the overlay's .cal-dot, 250 ms ease-out between) ———
const CAL = [[0.5, 0.5], [0.08, 0.12], [0.92, 0.12], [0.92, 0.88], [0.08, 0.88]].map(([x, y]) => [PAGE.x + x * PAGE.w, PAGE.y + y * PAGE.h]);

// ——— the app's own clicks (drawn by AgentCursor below) ———
// [click frame, page point, label]. Typing starts 3 frames after the click on a field.
const AG: [number, [number, number], string][] = [
  [F.ag.from, [470, 203], "Type London Kings Cross"],
  [F.ag.to, [470, 259], "Type York"],
  [F.ag.who, [500, 460], "Add your railcard"],
  [F.ag.find, [450, 596], "Search"],
  [F.ag.train, [560, 390], "Pick the 09:30, direct"],
  [F.ag.assist, [1086, 388], "Add Passenger Assist"],
  [F.ag.cont, [1202, 532], "Continue"],
];
const AG_ZOOM = 1.8;
const AG_START = scr(820, 430);
const PRESS: Record<number, [number, number, number, number]> = { [F.ag.find]: [274, 572, 352, 48], [F.ag.cont]: [1058, 508, 288, 48] };

// ——— Camera = the eye ———
// Keyframes [frame, cx, cy, scale, spring]; the camera is the sum of springs between them.
type Cfg = { damping: number; stiffness: number; mass: number };
type Key = [number, number, number, number, Cfg];
const SNAP: Cfg = { damping: 26, stiffness: 520, mass: 0.45 };   // a saccade: there in about five frames
const DIVE: Cfg = { damping: 24, stiffness: 330, mass: 0.55 };   // a quick zoom in
const OUT: Cfg = { damping: 26, stiffness: 240, mass: 0.6 };     // a quick zoom out
const SACCADE: Cfg = { damping: 20, stiffness: 230, mass: 0.6 }; // the Yes / No looks (as the user liked them)
const SLOW: Cfg = { damping: 26, stiffness: 60, mass: 1 };
const FOLLOW: Cfg = { damping: 24, stiffness: 300, mass: 0.5 }; // the camera riding on the app's cursor
const LIFT = 45;
const KEYS: Key[] = [
  [0, 960, 540, 1, SNAP],
  // The mouse: one quick lean in on the search form, then out.
  [F.clicks[0] - 12, 760, 500, 1.32, DIVE],
  [F.clicksEnd, 960, 540, 1, OUT],
  // Calibration: the eye follows the dot.
  ...F.hops.map((t, k): Key => [t + 1, CAL[k][0], CAL[k][1], 1.22, k === 0 ? DIVE : SNAP]),
  [F.calEnd, 960, 540, 1, OUT],
  // The board: snap to each card, rest, snap on. Then out before the eyes close.
  ...F.tour.map(([i, t], k): Key => [t - LAND, QUAD[i][0], QUAD[i][1] + LIFT, 1.75, k === 0 ? DIVE : SNAP]),
  [F.back1, 960, 540, 1, OUT],
  // Wink Wink, Nudge Nudge at work: zoomed in on its cursor, which stays near the middle while the page moves under it.
  [F.a0, AG_START[0], AG_START[1], AG_ZOOM, DIVE],
  ...AG.map(([t, at]): Key => [t - 9, ...scr(...at), AG_ZOOM, FOLLOW] as Key),
  [F.agentEnd, 960, 540, 1, OUT],
  [F.look5no - LAND, PAIR[1][0] - 120, PAIR[1][1] + 40, 1.22, DIVE],
  [F.look5yes - LAND, PAIR[0][0] + 60, PAIR[0][1] + 40, 1.22, SACCADE],
  [F.back5, 960, 540, 1, OUT],
  [F.push6, 780, 560, 1.2, SLOW],
  [F.back6, 960, 540, 1, OUT],
];
function cameraAt(f: number, fps: number) {
  let [, cx, cy, s] = KEYS[0];
  for (let k = 1; k < KEYS.length; k++) {
    const [t, x, y, z, cfg] = KEYS[k];
    const p = spring({ frame: f - t, fps, config: cfg });
    const [, px, py, pz] = KEYS[k - 1];
    cx += (x - px) * p; cy += (y - py) * p; s += (z - pz) * p;
  }
  return { cx, cy, s: Math.max(1, s) };
}
// Fixational drift while the eye rests: tiny and slow.
const drift = (f: number) => [2.5 * Math.sin(f * 0.19) + 1.2 * Math.sin(f * 0.47 + 0.7), 2 * Math.sin(f * 0.23 + 1.3) + 1 * Math.sin(f * 0.61)];

// ——— the app's pick, frame by frame ———
const PICK_CSS = `
.film .gaze-grid[data-committed] .tile[data-state="picked"] { scale: var(--press, 1); }
.film .gaze-grid[data-committed] .tile:not([data-state="picked"]) { opacity: var(--rest, .28) !important; scale: 1 !important; }
`;
type Pick = { open: number; gaze: [number, number][]; close: number; flash: number; hide: number; pick: number; tag: string };
function pickState(f: number, fps: number, b: Pick) {
  const shown = ease(ramp(f, b.open, b.open + 7)) * (1 - ease(ramp(f, b.hide, b.hide + 7)));
  let looking = -1;
  for (const [i, t] of b.gaze) if (f >= t) looking = i;
  const holding = inRange(f, b.close, b.flash);
  const hold = holding ? (f - b.close) / (b.flash - b.close) : 0;
  const picked = f >= b.flash;
  // The settle: as the white lifts (about 10 frames in), the picked tile gives a small press and springs back,
  // and the other tiles fall away. Soft and slow enough to be felt more than seen.
  const SETTLE = 10;
  const pt = (f - b.flash - SETTLE) / (0.42 * fps);
  const press = pt >= 0 && pt <= 1 ? interpolate(pt, [0, 0.32, 0.72, 1], [1, 0.972, 1.006, 1], { easing: Easing.inOut(Easing.sin) }) : 1;
  const rest = interpolate(f, [b.flash + SETTLE - 2, b.flash + SETTLE + 8], [1, 0.28], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const dim = holding ? Math.min(1, (f - b.close) / 4) * (0.95 - 0.23 * hold) : 0;
  // The flash: straight to full white, held for about a quarter of a second, then a slower fade (0.7 s in all).
  const ft = (f - b.flash) / (0.7 * fps);
  const flash = ft >= 0 && ft <= 1 ? interpolate(ft, [0, 0.03, 0.36, 1], [0, 1, 1, 0], { easing: Easing.out(Easing.quad) }) : 0;
  return { ...b, shown, looking: picked ? -1 : looking, holding, hold, picked, press, rest, dim, flash };
}
function Board({ st, tiles, cols, rows }: { st: ReturnType<typeof pickState>; tiles: object[]; cols: number; rows: number }) {
  if (st.shown <= 0) return null;
  return (
    <div style={{ position: "absolute", inset: 0, opacity: st.shown, transform: `scale(${0.985 + 0.015 * st.shown})`, ["--press" as string]: st.press, ["--rest" as string]: st.rest }}>
      <GazeGrid cols={cols} rows={rows} tiles={tiles} visible skin="glass" looking={st.looking} progress={st.hold} closed={st.holding}
        selection={st.picked ? { cell: st.pick, state: "picked", tag: st.tag } : undefined} />
    </div>
  );
}

// ——— The Stickies note ———
// A copy of a macOS Stickies window: pale yellow paper, a slightly deeper title strip with the close box on the left
// and the collapse box on the right, square to the screen. Text in the system font, typed with a caret.
const NOTE_C = { x: 960, y: 466 }, NOTE_S = 740; // a square note; short lines simply fill less of it
const STICKY = { paper: "#FFF8B0", bar: "#F6E985", edge: "rgba(120,100,0,.22)", ink: "#1d1d1f", select: "#B4D5FE" };

function noteState(f: number, fps: number) {
  const n = F.notes.find((m) => f >= m.open && f <= m.close + CLOSE + 2);
  if (!n) return null;
  const pIn = spring({ frame: f - n.open, fps, config: { damping: 16, stiffness: 220, mass: 0.6 } });
  const pOut = Easing.in(Easing.cubic)(ramp(f, n.close, n.close + CLOSE));
  return { n, p: pIn * (1 - pOut) };
}

function StickyNote({ f, fps }: { f: number; fps: number }) {
  const st = noteState(f, fps);
  if (!st) return null;
  const { n, p } = st;
  let li = 0;
  for (let k = 0; k < n.lines.length; k++) if (f >= n.lines[k].at) li = k;
  const line = n.lines[li];
  // Before a new line is typed, the old one is selected (blue), then typed over.
  const sel = n.lines[li + 1] && f >= n.lines[li + 1].at - SELECT && f < n.lines[li + 1].at;
  const cur = sel ? n.lines[li] : line;
  const shown = sel ? cur.text : cur.text.slice(0, cur.times.filter((t) => f >= t).length);
  const lastKey = cur.times.filter((t) => f >= t).pop() ?? cur.at;
  const typing = !sel && shown.length < cur.text.length && f >= cur.at;
  const caretOn = !sel && (typing || f - lastKey < 3 || Math.floor((f - lastKey) / 15) % 2 === 0);
  const [ix, iy] = DOCK_ICON("stickies");
  const q = Math.min(1, p);
  const blur = (1 - q) * 8;
  return (
    <div style={{
      position: "absolute", left: NOTE_C.x, top: NOTE_C.y, width: NOTE_S, height: NOTE_S,
      transform: `translate(-50%, -50%) translate(${(ix - NOTE_C.x) * (1 - q)}px, ${(iy - NOTE_C.y) * (1 - q)}px) scale(${0.05 + 0.95 * p})`,
      opacity: clamp(p * 3, 0, 1), filter: blur > 0.3 ? `blur(${blur}px)` : undefined,
      background: STICKY.paper, borderRadius: 10, overflow: "hidden",
      boxShadow: `0 0 0 1px ${STICKY.edge}, 0 30px 70px -12px rgba(40,24,90,.45), 0 8px 20px rgba(40,24,90,.18)`,
    }}>
      <div style={{ position: "relative", height: 36, background: STICKY.bar, borderBottom: `1px solid ${STICKY.edge}` }}>
        <div style={{ position: "absolute", left: 14, top: 10, width: 14, height: 14, border: "1.5px solid rgba(90,75,0,.45)", borderRadius: 2 }} />
        <div style={{ position: "absolute", right: 14, top: 10, width: 14, height: 14, border: "1.5px solid rgba(90,75,0,.45)", borderRadius: 2 }}>
          <div style={{ position: "absolute", left: 2, right: 2, top: 4, height: 1.5, background: "rgba(90,75,0,.45)" }} />
        </div>
      </div>
      <div style={{ boxSizing: "border-box", padding: "44px 54px", fontFamily: "var(--sys)", fontWeight: 600, fontSize: 86, lineHeight: 1.1, letterSpacing: -1.9, color: STICKY.ink, fontFeatureSettings: '"ss01"' }}>
        <span style={{ background: sel ? STICKY.select : undefined, borderRadius: 3, boxDecorationBreak: "clone", WebkitBoxDecorationBreak: "clone" }}>{shown}</span>
        <span style={{ display: "inline-block", width: 4, height: 84, marginLeft: 3, verticalAlign: "-14px", background: STICKY.ink, opacity: caretOn ? 1 : 0 }} />
      </div>
    </div>
  );
}

// ——— the app's eye: the dark pill ———
function EyePill({ f, fps, open, look }: { f: number; fps: number; open: number; look: [number, number] }) {
  const p = spring({ frame: f - 2, fps, config: { damping: 15, stiffness: 120, mass: 0.9 } });
  const blur = Math.abs(1 - p) * 14;
  return (
    <div style={{
      position: "absolute", left: 960, top: 962, transform: `translate(-50%, -100%) translateY(${(1 - p) * 200}px)`,
      filter: blur > 0.3 ? `blur(${blur}px)` : undefined, padding: "12px 30px", borderRadius: 26, background: "#141414",
      boxShadow: "0 0 0 1px rgba(255,255,255,.08), 0 18px 40px -10px rgba(30,20,70,.6)",
    }}>
      <GlanceMark size={54} open={open} look={look} />
    </div>
  );
}

// ——— The mouse at the start, drawn on the page with each click's effect ———
function MouseClicks({ f }: { f: number }) {
  if (f < F.clicks[0] - 12 || f > F.clicksEnd + 8) return null;
  const m = mouseAt(f);
  const [mx, my] = [m.x - PAGE.x, m.y - PAGE.y];
  const fade = 1 - ramp(f, F.clicksEnd, F.clicksEnd + 8);
  const t = m.k >= 0 ? F.clicks[m.k] : -99;
  const rp = (f - t) / 10;
  const tg = m.k >= 0 ? TARGETS[m.k] : null;
  const checkOff = f >= F.clicks[5]; // the checkbox is unticked by its click
  return (
    <div style={{ position: "absolute", inset: 0, opacity: fade }}>
      {checkOff && <div style={{ position: "absolute", left: 274, top: 520, width: 24, height: 24, borderRadius: 4, background: "#fff", boxShadow: `inset 0 0 0 2px ${T.sub}` }} />}
      {f >= F.clicks[2] && (
        <>
          <div style={{ position: "absolute", left: 274, top: 303, width: 117, height: 37, background: "#fff", border: `1px solid ${T.line}`, borderRadius: "8px 0 0 8px", boxSizing: "border-box", display: "grid", placeItems: "center", fontSize: 16, color: T.sub, fontFamily: T.sys }}>One-way</div>
          <div style={{ position: "absolute", left: 391, top: 303, width: 117, height: 37, background: T.blueTint, boxShadow: `${T.blue} 0 0 0 2px inset`, boxSizing: "border-box", display: "grid", placeItems: "center", fontSize: 16, fontWeight: 600, color: T.blue, fontFamily: T.sys }}>Return</div>
        </>
      )}
      {tg && tg.kind !== "check" && tg.kind !== "toggle" && (
        <div style={{
          position: "absolute", left: tg.box[0] - 3, top: tg.box[1] - 3, width: tg.box[2] + 6, height: tg.box[3] + 6, borderRadius: 6,
          boxShadow: tg.kind === "link" ? undefined : `0 0 0 2px ${T.mint}`, borderBottom: tg.kind === "link" ? `2px solid ${T.ink}` : undefined,
          background: tg.kind === "button" && rp < 0.6 ? "rgba(0,0,0,.18)" : undefined,
        }} />
      )}
      {/* Screen Studio-style click ring */}
      {rp >= 0 && rp <= 1 && (
        <div style={{ position: "absolute", left: mx, top: my, width: 44, height: 44, margin: -22, borderRadius: "50%", background: "rgba(20,20,30,.16)", border: "2px solid rgba(20,20,30,.35)", transform: `scale(${0.4 + rp * 0.9})`, opacity: 1 - rp }} />
      )}
      {/* The macOS pointer */}
      <svg viewBox="0 0 24 24" style={{ position: "absolute", left: mx - 5, top: my - 3, width: 34, height: 34, filter: "drop-shadow(0 2px 3px rgba(0,0,0,.35))", transform: `scale(${rp >= 0 && rp < 0.4 ? 0.9 : 1})`, transformOrigin: "5px 3px" }}>
        <path d="M5 3 L5 19.5 L9.2 15.6 L12 21.6 L14.6 20.4 L11.9 14.6 L17.6 14.6 Z" fill="#000" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

// ——— Wink Wink, Nudge Nudge clicks and types, on the real page. Its cursor: white with a dark edge and a label, unlike the person's black pointer ———
function agentAt(f: number) {
  let [x, y] = AG_START, label = AG[0][2], k = -1;
  for (let i = 0; i < AG.length; i++) {
    const [t, at, l] = AG[i];
    if (f < t - 9) break;
    const p = Easing.out(Easing.cubic)(ramp(f, t - 9, t - 1));
    const [tx, ty] = scr(...at);
    x += (tx - x) * p; y += (ty - y) * p; label = l;
    if (f >= t) k = i;
  }
  return { x, y, label, k };
}
const typed = (str: string, a: number, f: number) => str.slice(0, typeTimes(str, a, 7).filter((t) => f >= t).length);
function homeSearch(f: number) {
  const g = F.ag;
  if (f < g.from) return {};
  return {
    from: typed(FILLED.from!, g.from + 3, f) || undefined,
    to: f >= g.to ? typed(FILLED.to!, g.to + 3, f) || undefined : undefined,
    who: f >= g.who + 2 ? FILLED.who : undefined, railcard: f >= g.who + 2 ? FILLED.railcard : undefined,
    focus: f < g.to ? ("from" as const) : f < g.who ? ("to" as const) : undefined,
    caret: f % 16 < 8,
  };
}
function AgentCursor({ f }: { f: number }) {
  if (f < F.a0 || f > F.agentEnd + 8) return null;
  const c = agentAt(f);
  const fade = ease(ramp(f, F.a0, F.a0 + 6)) * (1 - ease(ramp(f, F.agentEnd, F.agentEnd + 8)));
  const t = c.k >= 0 ? AG[c.k][0] : -99;
  const rp = (f - t) / 12;
  const press = PRESS[t];
  return (
    <div style={{ position: "absolute", inset: 0, opacity: fade }}>
      {press && rp >= 0 && rp < 0.5 && <div style={{ position: "absolute", left: PAGE.x + press[0], top: PAGE.y + press[1], width: press[2], height: press[3], borderRadius: 4, background: "rgba(0,0,0,.2)" }} />}
      {rp >= 0 && rp <= 1 && (
        <div style={{ position: "absolute", left: c.x, top: c.y, width: 30, height: 30, margin: -15, borderRadius: "50%", border: "1.5px solid #fff", boxShadow: "0 0 0 1px rgba(20,20,20,.45)", transform: `scale(${0.5 + rp * 1.1})`, opacity: 1 - rp }} />
      )}
      <svg viewBox="0 0 28 28" style={{ position: "absolute", left: c.x - 5, top: c.y - 2, width: 30, height: 30, filter: "drop-shadow(0 2px 5px rgba(20,20,20,.35))", transform: `scale(${rp >= 0 && rp < 0.35 ? 0.88 : 1})`, transformOrigin: "4px 2px" }}>
        <path d="M4 2 L4 22 L9.5 17 L13 25 L16.5 23.5 L13 15.5 L21 15.5 Z" fill="#fff" stroke="#141414" strokeWidth="2" strokeLinejoin="round" />
      </svg>
      <div className="cursor-label" style={{ position: "absolute", left: c.x + 22, top: c.y + 22, fontSize: 13, padding: "5px 9px", borderRadius: 5, whiteSpace: "nowrap" }}>{c.label}</div>
    </div>
  );
}

export function Film() {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (f >= F.cut) {
    const blink = inRange(f, F.cut + 32, F.cut + 37) ? 0 : 1;
    return (
      <AbsoluteFill style={{ background: "#000", alignItems: "center", justifyContent: "center", color: "#fff", fontFamily: "var(--font-sans)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 34 }}>
          <GlanceMark size={150} mono="#fff" open={blink} />
          <span style={{ fontSize: 120, fontWeight: 700, letterSpacing: -5, lineHeight: 1, whiteSpace: "nowrap" }}>Wink Wink, Nudge Nudge</span>
        </div>
      </AbsoluteFill>
    );
  }

  const b1 = pickState(f, fps, { open: F.open1, gaze: F.tour, close: F.close1, flash: F.flash1, hide: F.hide1, pick: 0, tag: "Starting" });
  const NEVER = 1e9;
  const b5 = pickState(f, fps, { open: F.open5, gaze: [[1, F.look5no], [0, F.look5yes]], close: NEVER, flash: NEVER, hide: F.hide5, pick: 0, tag: "Starting" });
  const boards = [b1, b5];
  const veil = Math.max(...boards.map((b) => b.shown));
  const dim = Math.max(...boards.map((b) => b.dim));
  const flash = Math.max(...boards.map((b) => b.flash));
  const holding = boards.some((b) => b.holding);

  const blinks = f >= F.blink2 + 3 ? 2 : f >= F.blink1 + 3 ? 1 : 0;
  const showBlinks = inRange(f, F.blink1 + 3, F.open1 + 2);

  // Calibration: the page goes near-white and the black dot hops (250 ms ease-out).
  const calOn = ease(ramp(f, F.hops[0] - 6, F.hops[0])) * (1 - ease(ramp(f, F.calEnd, F.calEnd + 6)));
  let dot: [number, number] | null = null;
  if (inRange(f, F.hops[0] - 6, F.calEnd + 6)) {
    let k = 0;
    for (let i = 0; i < F.hops.length; i++) if (f >= F.hops[i]) k = i;
    const from = CAL[Math.max(0, k - 1)], to = CAL[k];
    const e = k === 0 ? 1 : Easing.out(Easing.cubic)(ramp(f, F.hops[k], F.hops[k] + 7.5));
    dot = [from[0] + (to[0] - from[0]) * e - PAGE.x, from[1] + (to[1] - from[1]) * e - PAGE.y];
  }

  const page = f >= F.confirmed ? "confirmed" : f >= F.ag.find + 6 ? "results" : "home";
  const url = page === "confirmed" ? `${STRAINLINE_URL}/book/confirmation` : page === "results" ? `${STRAINLINE_URL}/book/results` : STRAINLINE_URL;
  const confirmedIn = ease(ramp(f, F.confirmed, F.confirmed + 3));

  // Camera = the eye, with motion blur from speed and a little drift while it rests.
  const c = cameraAt(f, fps), c0 = cameraAt(f - 1, fps);
  const zoomAmt = clamp((c.s - 1) / 0.75, 0, 1);
  const [dx, dy] = drift(f).map((v) => v * zoomAmt * (holding ? 0.2 : 1));
  const tx = clamp(960 - c.cx * c.s + dx, 1920 - 1920 * c.s, 0);
  const ty = clamp(540 - c.cy * c.s + dy, 1080 - 1080 * c.s, 0);
  const speed = Math.hypot((c.cx - c0.cx) * c.s, (c.cy - c0.cy) * c.s) + Math.abs(c.s - c0.s) * 450;
  const blur = Math.min(7, speed / 26);

  const note = noteState(f, fps);
  const noteP = note ? clamp(note.p, 0, 1) : 0;
  const shade = noteP * 0.22;

  const montage = inRange(f, F.a0, F.agentEnd);
  const cur = agentAt(f), mouse = mouseAt(f);
  const clicking = inRange(f, F.clicks[0] - 12, F.clicksEnd);
  const look: [number, number] = montage
    ? [clamp((cur.x - 960) / 500, -1, 1), clamp((cur.y - 560) / 260, -1, 1)]
    : clicking ? [clamp((mouse.x - 960) / 600, -1, 1), clamp((mouse.y - 600) / 300, -1, 1)]
    : noteP > 0.5 ? [0.2, -0.8] : [clamp((c.cx - 960) / 560, -1, 1), clamp((c.cy - 560) / 260, -1, 1)];
  const shut = inRange(f, F.blink1, F.blink1 + 4) || inRange(f, F.blink2, F.blink2 + 4) || holding;
  const app = noteP > 0.5 ? "Stickies" : "Chrome";

  return (
    <AbsoluteFill className="film" style={{ background: "#000", overflow: "hidden" }}>
      <style>{PICK_CSS}</style>
      <AbsoluteFill style={{ transform: `translate(${tx}px, ${ty}px) scale(${c.s})`, transformOrigin: "0 0", filter: blur > 0.4 ? `blur(${blur}px)` : undefined }}>
        <Wallpaper />
        <MenuBar app={app} />
        <ChromeWindow {...WIN} url={url} title={STRAINLINE_TITLE} favicon={<StrainlineFavicon />}>
          {page === "home" ? <HomePage search={homeSearch(f)} /> : <ResultsPage selected={f >= F.ag.train} assist={f >= F.ag.assist} />}
          {page === "confirmed" && <div style={{ position: "absolute", inset: 0, opacity: confirmedIn }}><ConfirmedPage /></div>}
          <MouseClicks f={f} />
          {calOn > 0 && <div className="layer dim" style={{ opacity: calOn }} />}
          {dot && <div className="cal-dot" style={{ position: "absolute", left: dot[0], top: dot[1], opacity: calOn }} />}
          {veil > 0 && <div className="layer veil" data-on="" style={{ opacity: veil }} />}
          <Board st={b1} tiles={ACTIONS} cols={2} rows={2} />
          <Board st={b5} tiles={CONFIRM} cols={2} rows={1} />
          {showBlinks && <div className="blink-counter surface" style={{ position: "absolute" }}>{[0, 1, 2].map((i) => <i key={i} data-on={i < blinks || undefined} />)}</div>}
          {dim > 0 && <div className="layer" style={{ background: "#000", opacity: dim }} />}
          {flash > 0 && <div className="layer" style={{ background: "#FFFFFF", opacity: flash }} />}
        </ChromeWindow>
        <AgentCursor f={f} />
        {shade > 0 && <AbsoluteFill style={{ background: "rgb(28,20,54)", opacity: shade }} />}
        <Dock running={["finder", "chrome", "stickies"]} />
      </AbsoluteFill>
      <StickyNote f={f} fps={fps} />
      <EyePill f={f} fps={fps} open={shut ? 0 : 1} look={look} />
      {/* The pick flash fills the whole screen, bright enough to see through closed eyelids. */}
      {flash > 0 && <AbsoluteFill style={{ background: "#FFFFFF", opacity: flash * 0.96 }} />}

      {/* Sound: the app's own (sim/look/states.js), and its click for every mouse and agent click. No music. */}
      {boards.flatMap((b) => b.gaze.map(([, t]) => <Sequence key={"g" + t} from={t}><Audio src={staticFile("sfx/tick.wav")} /></Sequence>))}
      {F.hops.map((t) => <Sequence key={"h" + t} from={t}><Audio src={staticFile("sfx/tick.wav")} volume={0.6} /></Sequence>)}
      <Sequence from={b1.close}><Audio src={staticFile("sfx/hold.wav")} /></Sequence>
      <Sequence from={b1.flash}><Audio src={staticFile("sfx/confirm.wav")} /></Sequence>
      {[F.blink1, F.blink2].map((t) => <Sequence key={"b" + t} from={t + 3}><Audio src={staticFile("sfx/tick.wav")} volume={0.6} /></Sequence>)}
      {/* Trackpad clicks: soft and low, four variants in turn, a little louder or quieter each time. the app's own clicks sit a bit lower. */}
      {[...F.clicks, ...AG.map(([t]) => t)].map((t, i) => (
        <Sequence key={"k" + t} from={t}><Audio src={staticFile(`sfx/tap-${1 + ((i * 3 + Math.floor(rnd(i, 5) * 2)) % 4)}.wav`)} volume={(i < F.clicks.length ? 0.9 : 0.7) * (0.85 + 0.3 * rnd(i, 9))} /></Sequence>
      ))}
      {KEY_SFX.map(([t, src, v], i) => <Sequence key={"t" + i} from={t}><Audio src={staticFile(src)} volume={v} /></Sequence>)}
    </AbsoluteFill>
  );
}

// For checking stills: frames at each beat.
export const FILM_CHECK = F;
