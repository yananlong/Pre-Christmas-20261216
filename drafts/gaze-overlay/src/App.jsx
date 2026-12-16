import { useEffect, useMemo, useRef, useState } from "react";
import { useGaze, GazeCalibration, cellName, playCellTone } from "react-gaze-tracker";
import { Overlay, BANKS, createDoubleBlink, setSelectSound } from "eyenav-ui";
import "eyenav-ui/eyenav.css";
import "eyenav-ui/overlay.css";
import "./demo.css";

setSelectSound(playCellTone);

/*
 * Demo shell: a stand-in booking page with <AnswerOverlay> on top, wired to react-gaze-tracker
 * (3 x 3 grid, long blink, short blinks) with a mouse fallback, operator keys and a status panel.
 * The board itself is <Overlay> from packages/eyenav-ui (the Wink Wink, Nudge Nudge design system).
 */

const params = new URLSearchParams(location.search);
const num = (k, d) => (params.has(k) && Number.isFinite(+params.get(k)) ? +params.get(k) : d);

// Stand-in questions. In the real flow these come from the assistant.
const QUESTIONS = ["Shall I check you in now?", "Do you want to choose a seat?", "Is the passport number right?"];

function CheckInPage() {
  return (
    <div className="page" aria-hidden="true">
      <div className="page-bar"><b>Online check-in</b><span>My booking</span><span>Flight status</span><span>Help</span></div>
      <div className="page-main">
        <div className="page-card">
          <h3>Check in for your flight</h3>
          <div className="page-field"><span>Booking reference</span><i>ABC123</i></div>
          <div className="page-field"><span>Last name</span><i /></div>
          <div className="page-field"><span>Passport number</span><i className="err">9 digits</i><em>Passport number must be exactly 9 digits (no spaces).</em></div>
          <div className="page-field"><span>Passport expiry</span><i>MM/YYYY</i></div>
          <span className="page-cta">Check in</span>
        </div>
        <div className="page-card page-sum">
          <h3>Your trip</h3>
          <p><span>Passengers</span>1 adult</p>
          <p><span>Bags</span>1 cabin bag</p>
          <p><span>Seat</span>Not chosen</p>
          <p><span>Check-in</span>Open</p>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const ui = useRef(null);
  const [mode, setMode] = useState("mouse");
  const [q, setQ] = useState(0);
  const [cal, setCal] = useState(false);
  const [wantCal, setWantCal] = useState(false);
  const [calResult, setCalResult] = useState(null);
  const [panel, setPanel] = useState(params.get("panel") !== "0");
  const [log, setLog] = useState([]);
  const note = (text) => setLog((l) => [text, ...l].slice(0, 6));

  // Input for the overlay: gaze (eyes) or the pointer (mouse). In mouse mode click = long blink, double-click = double blink.
  const gazeRef = useRef(null), mouseRef = useRef(null), blinkRef = useRef(0);
  const input = useRef(null);
  input.current = {
    mode,
    getPoint: () => {
      if (input.current.mode === "mouse") return mouseRef.current;
      const g = gazeRef.current;
      return g && performance.now() - g.t < 300 ? g : null;
    },
    getBlink: () => (input.current.mode === "eyes" ? blinkRef.current : 0),
  };

  const doubles = useMemo(() => createDoubleBlink((cell) => {
    if (input.current.mode !== "eyes") return;
    note(`double blink, ${cellName(cell, 3)}`);
    ui.current?.command();
  }), []);

  const gaze = useGaze({
    grid: 3,
    longBlinkMs: 400, // long enough that a natural blink never selects
    sound: false,     // the design system plays the note on every choice
    onGaze: (p) => { gazeRef.current = { x: p.x, y: p.y, t: performance.now() }; },
    onSelect: () => { if (input.current.mode === "eyes") ui.current?.select(); },
    onBlink: (cell, ms) => doubles.blink(cell, ms),
  });
  useEffect(() => { blinkRef.current = gaze.blinkProgress; }, [gaze.blinkProgress]);

  useEffect(() => {
    const move = (e) => { mouseRef.current = { x: e.clientX, y: e.clientY }; };
    const leave = () => { mouseRef.current = null; };
    addEventListener("mousemove", move);
    document.addEventListener("mouseleave", leave);
    return () => { removeEventListener("mousemove", move); document.removeEventListener("mouseleave", leave); };
  }, []);

  // Start the tracker, then calibrate as soon as the camera and model are ready.
  const startEyes = () => {
    if (gaze.status === "ready" || gaze.status === "tracking") setCal(true);
    else if (gaze.status !== "loading") { setWantCal(true); gaze.start(); }
  };
  useEffect(() => {
    if (wantCal && gaze.status === "ready") { setWantCal(false); setCal(true); }
    if (gaze.status === "error") setWantCal(false);
  }, [wantCal, gaze.status]);

  const assistantAsks = () => { setQ((n) => (n + 1) % QUESTIONS.length); ui.current?.ask(); };

  // Operator keys.
  const keys = useRef(null);
  keys.current = { startEyes, assistantAsks, calibrated: gaze.calibrated, status: gaze.status };
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase(), s = keys.current;
      if (k === "e") s.startEyes();
      else if (k === "m") setMode((m) => (m === "mouse" && s.calibrated ? "eyes" : "mouse"));
      else if (k === "c" && s.status !== "idle" && s.status !== "loading") setCal(true);
      else if (k === "h") ui.current?.toggle();
      else if (k === "a") s.assistantAsks();
      else if (k === "d") setPanel((p) => !p);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const onSay = ({ mode: bankMode, label }) => {
    note(`said "${label}"`);
    if ("speechSynthesis" in window) {
      speechSynthesis.cancel();
      speechSynthesis.speak(new SpeechSynthesisUtterance(label));
    }
    // Stand-in assistant: once a question is answered, it asks the next one.
    if (bankMode === "ask") setTimeout(() => setQ((n) => (n + 1) % QUESTIONS.length), 2200);
  };

  const eyes = mode === "eyes";
  const loading = gaze.status === "loading" || wantCal;

  return (
    <>
      <CheckInPage />

      {!cal && (
        <Overlay ref={ui} input={input} question={QUESTIONS[q]} onSay={onSay}
          initialBank={Math.max(0, BANKS.findIndex((b) => b.id === params.get("bank")))}
          startHidden={params.get("hidden") === "1"} />
      )}

      <GazeCalibration gaze={gaze} active={cal}
        onDone={(r) => { setCal(false); if (r) { setCalResult(r); setMode("eyes"); setPanel(false); } }} />

      {panel && (
        <aside className="op-panel">
          <div><b>Input</b> {mode} · <b>Tracker</b> {gaze.status}{gaze.face.found ? ` · face ${Math.round(gaze.face.distance)} cm` : ""}</div>
          <div><b>Looking at</b> {gaze.quadrant === null ? "–" : cellName(gaze.quadrant, 3)}{eyes ? ` · blink ${Math.round(gaze.blinkProgress * 100)}%` : ""}</div>
          {calResult && <div><b>Calibration</b> {calResult.hits}/{calResult.total} ({calResult.quality})</div>}
          {gaze.error && <div className="op-panel-err">{String(gaze.error.message || gaze.error)}</div>}
          <button type="button" onClick={startEyes} disabled={loading}>
            {loading ? (gaze.progress === "model" ? "Loading model…" : "Starting camera…") : gaze.calibrated ? "Recalibrate" : "Start eye tracking"}
          </button>
          <div className="op-panel-keys">E eyes · M mouse/eyes · C calibrate · H hide/show · A assistant asks · D this panel · click = long blink · double-click = double blink</div>
          {log.length > 0 && <ol>{log.map((l, i) => <li key={i}>{l}</li>)}</ol>}
        </aside>
      )}
    </>
  );
}
