import { useEffect, useState } from "react";
import { useOverlay } from "../store.js";

// Small feedback surfaces around the grid: distance tuner, voice prompt, triple-blink counter, raw gaze point.

// Distance from the screen, read like a guitar tuner: too close, just right, too far.
const TUNE_SPAN = 0.45, TUNE_TOL = 0.15; // the bar covers a face-size ratio of 1 ± 0.45; "just right" is 1 ± 0.15
// Only shows up when you need to move, so it never sits on top of a choice while you're fine.
// It stays a moment after you're back in range, so you see "Just right" before it goes.
export function DistanceTuner() {
  const { visible, status, ratio } = useOverlay((s) => s.tuner);
  const none = status === "no-face" || !(ratio > 0);
  const ok = !none && Math.abs(ratio - 1) <= TUNE_TOL;
  const [needed, setNeeded] = useState(!ok);
  useEffect(() => {
    if (!ok) { setNeeded(true); return; }
    const id = setTimeout(() => setNeeded(false), 1200);
    return () => clearTimeout(id);
  }, [ok]);
  if (!visible || !needed) return null;
  const pos = none ? 0.5 : Math.min(1, Math.max(0, 0.5 + (ratio - 1) / (2 * TUNE_SPAN)));
  const label = none ? "Looking for you…" : ok ? "Just right" : ratio < 1 ? "Too close" : "Too far";
  const hint = none ? "" : ok ? "Hold still" : ratio < 1 ? "Lean back" : "Lean in";
  return (
    <div className="tuner surface" data-ok={ok || undefined} data-none={none || undefined} role="meter" aria-label="Distance from the screen" aria-valuetext={label}>
      <div className="top"><span className="lbl">{label}</span><span className="hint">{hint}</span></div>
      <div className="bar"><i className="mid" /><i className="needle" style={{ left: `${pos * 100}%` }} /></div>
      <div className="ends"><span>Too close</span><span>Too far</span></div>
    </div>
  );
}

export function VoicePrompt() {
  const { state, text, level } = useOverlay((s) => s.voice);
  if (!state) return null;
  const l = Math.min(1, (level || 0) * 9);
  const msg = text || (state === "listen" ? "Listening… say your task" : state === "think" ? "Transcribing…" : "");
  return (
    <div className="voice surface" data-state={state} role="status">
      <div className="bars">
        {[0, 1, 2, 3, 4].map((i) => (
          <i key={i} style={{ height: state === "listen" ? `${4 + Math.round(l * 18 * (0.45 + 0.55 * Math.sin((i + 1) * 1.7 + Date.now() / 90) ** 2))}px` : "8px" }} />
        ))}
      </div>
      <span>{msg}</span>
    </div>
  );
}

// Three quick blinks start voice. The dots count them.
export function BlinkCounter() {
  const n = useOverlay((s) => s.blinks);
  const voiceOn = useOverlay((s) => !!s.voice.state);
  if (!(n > 0) || voiceOn) return null;
  return <div className="blink-counter surface">{[0, 1, 2].map((i) => <i key={i} data-on={i < n || undefined} />)}</div>;
}

// The raw gaze point. Only shown in Test mode; otherwise the highlighted tile is the feedback.
export function GazePoint() {
  const show = useOverlay((s) => s.grid.visible && s.grid.mode === "test" && s.gaze.x != null);
  const x = useOverlay((s) => s.gaze.x), y = useOverlay((s) => s.gaze.y);
  if (!show) return null;
  const clamp = (v) => `${Math.min(1, Math.max(0, v)) * 100}%`;
  return <div className="gaze-point" style={{ left: clamp(x), top: clamp(y) }} />;
}
