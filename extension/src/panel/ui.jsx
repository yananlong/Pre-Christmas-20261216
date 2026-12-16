import { useEffect, useState } from "react";
import { speak, stopSpeaking } from "../lib/voice.js";

const paths = {
  speaker: "M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z",
  muted: "M4 9v6h4l5 4V5L8 9H4zm12.6 3 2.7-2.7-1.4-1.4-2.7 2.7-2.7-2.7-1.4 1.4 2.7 2.7-2.7 2.7 1.4 1.4 2.7-2.7 2.7 2.7 1.4-1.4z",
  gear: "M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1L15 3h-4l-.4 2.7a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L6.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1L11 21h4l.4-2.7a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5zM13 15.5A3.5 3.5 0 1 1 13 8.5a3.5 3.5 0 0 1 0 7z",
  mic: "M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V22h2v-3.1A7 7 0 0 0 19 12z",
  refresh: "M17.6 6.4A8 8 0 1 0 20 12h-2a6 6 0 1 1-1.8-4.2L13 11h7V4z",
  send: "M3 20l18-8L3 4v6l12 2-12 2z",
  eye: "M12 5C6 5 2 12 2 12s4 7 10 7 10-7 10-7-4-7-10-7zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm0-6a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  stop: "M7 7h10v10H7z",
  close: "M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z",
};
export const Icon = ({ name }) => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={paths[name]} /></svg>;

export function Field() {
  return <div className="field" aria-hidden="true"><i /><i /><i /><i /></div>;
}

export function Segmented({ value, options, onChange, label }) {
  const i = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className="seg" role="group" aria-label={label}>
      <span className="thumb" style={{ width: `calc((100% - 6px) / ${options.length})`, transform: `translateX(${i * 100}%)` }} />
      {options.map((o) => (
        <button key={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)} title={o.title}>{o.label}</button>
      ))}
    </div>
  );
}

export const GridGlyph = ({ n }) => (
  <span className="dots" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>{Array.from({ length: n * n }, (_, i) => <i key={i} />)}</span>
);

export function Switch({ checked, onChange, title, hint, disabled }) {
  return (
    <label className="switch" style={disabled ? { opacity: 0.5 } : null}>
      <span><b>{title}</b>{hint && <span className="muted">{hint}</span>}</span>
      <input type="checkbox" role="switch" checked={!!checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** A narrated line: shows the text, and reads it aloud with Voxtral (unless muted) when it changes. */
export function Say({ text, auto = true, muted }) {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    if (!auto || !text) return;
    let live = true;
    setSpeaking(!muted);
    speak(text).finally(() => live && setSpeaking(false));
    return () => { live = false; stopSpeaking(); };
  }, [text, auto, muted]);
  return (
    <div className={`say ${speaking ? "speaking" : ""}`} aria-live="polite">
      <span className="wave"><i /><i /><i /><i /></span>
      <span>{text}</span>
    </div>
  );
}

export function DistanceMeter({ distance }) {
  const { status, ratio } = distance;
  const pos = status === "no-face" ? 50 : Math.max(4, Math.min(96, 50 + (ratio - 1) * 160));
  const text = { "no-face": "Looking for your face…", "too-close": "A little too close", "too-far": "A little too far", "in-range": "Perfect distance" }[status];
  return (
    <div>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <span className="muted">Distance</span>
        <span className={`chip ${status === "in-range" ? "ok" : status === "no-face" ? "bad" : "warn"}`}><span className="led" />{text}</span>
      </div>
      <div className="meter"><span className="needle" style={{ left: `${pos}%`, opacity: status === "no-face" ? 0.3 : 1 }} /></div>
      <div className="meter-labels"><span>closer</span><span>in range</span><span>further</span></div>
    </div>
  );
}
