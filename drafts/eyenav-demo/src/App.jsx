import { useEffect, useMemo, useRef, useState } from "react";
import { useGaze } from "react-gaze-tracker";
import { EyeNavUI, createMockAgent, createDoubleBlink, ACTIONS, TOPICS, FAMILIES } from "eyenav-ui";
import { initialLang, saveLang } from "./i18n.js";
import { Calibration, DistanceMeter, CAL_PREVIEW } from "./Calibration.jsx";

/*
 * Demo shell: wires react-gaze-tracker (eyes), the mouse fallback, calibration, operator keys and
 * the debug panel into <EyeNavUI>. To embed Wink Wink, Nudge Nudge in another app, you only need EyeNavUI + an
 * input ref + an agent — see docs/INTEGRATION.md.
 */

const params = new URLSearchParams(location.search);
const calPreview = CAL_PREVIEW[params.get("cal")];
const PREVIEW_GAZE = { face: { found: true, distance: 58 }, gaze: { x: 0.36, y: 0.62 }, waitForFace: async () => false, calibrate: async () => { throw new Error("preview"); } };
const STALE_MS = 300; // ignore gaze older than this (blinks, lost face) so dwell pauses instead of firing

// ?screen=… opens a screen with stand-in data (mouse mode, no camera) for design review and tests.
const PREVIEWS = {
  home: { screen: "home" },
  ask: { screen: "ask" },
  confirm: { screen: "confirm", item: ACTIONS[0] },
  run: { screen: "run", item: ACTIONS[1], task: { kind: "action", item: ACTIONS[1] }, from: "confirm" },
  tell: { screen: "tell" },
  review: { screen: "review", topic: TOPICS[0], feeling: null },
  feeling: { screen: "review", topic: TOPICS[0], feeling: FAMILIES[0].words[2] },
  tone: { screen: "tone", topic: TOPICS[0], feeling: null },
  shade: { screen: "shade", topic: TOPICS[0], family: FAMILIES[0] },
  done: { screen: "done", task: { kind: "action", item: ACTIONS[0] } },
};
const preview = PREVIEWS[params.get("screen")];

export default function App() {
  // ---- input sources -------------------------------------------------------------------------
  const gazeRef = useRef(null);
  const mouseRef = useRef(null);
  const quadRef = useRef(null);
  const blinkRef = useRef(0);
  const uiRef = useRef(null);
  const [mode, setMode] = useState("mouse");
  const [grid, setGrid] = useState(params.get("grid") === "2" ? 2 : 3); // 3 × 3 is the chosen layout; ?grid=2 or key G for 2 × 2

  const input = useRef(null);
  input.current = {
    mode,
    getPoint: () => {
      if (input.current.mode === "mouse") return mouseRef.current;
      const g = gazeRef.current;
      return g && performance.now() - g.t < STALE_MS ? g : null;
    },
    getQuadrant: () => quadRef.current,
    getBlink: () => (input.current.mode === "eyes" ? blinkRef.current : 0),
  };

  const calBlinkRef = useRef(null); // set by the calibration result screen: a long blink finishes it
  const [lang, setLangState] = useState(initialLang);
  const setLang = (l) => { setLangState(l); saveLang(l); };
  const doubles = useMemo(() => createDoubleBlink(() => { if (input.current.mode === "eyes") uiRef.current?.command(); }), []);
  const gaze = useGaze({
    onBlink: (q, ms) => doubles.blink(q, ms), // two short blinks = a double blink → the •• command on that cell
    onGaze: (p) => { gazeRef.current = { x: p.x, y: p.y, t: performance.now() }; },
    onSelect: (q) => {
      if (calBlinkRef.current) calBlinkRef.current(q);
      else if (input.current.mode === "eyes") uiRef.current?.select();
    },
    longBlinkMs: 400, // long enough that a natural blink never selects
    sound: false,     // the dwell engine plays the cell's note itself (dwell and blink both end in fire())
  });
  useEffect(() => { quadRef.current = gaze.quadrant; }, [gaze.quadrant]);
  useEffect(() => { blinkRef.current = gaze.blinkProgress; }, [gaze.blinkProgress]);

  useEffect(() => {
    const move = (e) => { mouseRef.current = { x: e.clientX, y: e.clientY }; };
    const leave = () => { mouseRef.current = null; };
    addEventListener("mousemove", move);
    document.addEventListener("mouseleave", leave);
    return () => { removeEventListener("mousemove", move); document.removeEventListener("mouseleave", leave); };
  }, []);

  const agent = useMemo(() => createMockAgent(), []);

  // ---- calibration ----------------------------------------------------------------------------
  const [started, setStarted] = useState(!!preview);
  const [cal, setCal] = useState(false);
  const [wantCal, setWantCal] = useState(false);
  const [calResult, setCalResult] = useState(null);
  useEffect(() => {
    if (wantCal && gaze.status === "ready") { setWantCal(false); setCal(true); }
    if (gaze.status === "error") setWantCal(false);
  }, [wantCal, gaze.status]);

  // ---- operator keys + log --------------------------------------------------------------------
  const [debug, setDebug] = useState(false);
  const [log, setLog] = useState([]);
  const onEvent = (e) => { if (e.type === "select") setLog((l) => [{ ...e, mode: input.current.mode, grid }, ...l].slice(0, 10)); };
  useEffect(() => {
    const onKey = (e) => {
      const k = e.key.toLowerCase();
      if (k === "m") setMode((m) => (m === "mouse" && gaze.calibrated ? "eyes" : "mouse"));
      else if (k === "g") setGrid((g) => (g === 2 ? 3 : 2));
      else if (k === "d") setDebug((d) => !d);
      else if (k === "c" && gaze.status !== "idle" && gaze.status !== "loading") setCal(true);
      else if (k === "f") document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
      else if (k === "r") uiRef.current?.home();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [gaze.calibrated, gaze.status]);

  const loading = gaze.status === "loading" || wantCal;

  return (
    <div className={`app ${debug ? "debug" : ""}`}>
      {started ? (
        <EyeNavUI ref={uiRef} grid={grid} input={input} agent={agent} onEvent={onEvent} initial={preview}
          headerRight={
            <>
              {mode === "eyes" && <DistanceMeter distance={gaze.distance} />}
              <div className="head-right"><span className="mode">{mode === "eyes" ? "Eyes" : "Mouse"} · {grid}×{grid}</span></div>
            </>
          } />
      ) : (
        <div className="start">
          <div className="start-brand"><span className="eye" />Wink Wink, Nudge Nudge</div>
          <div className="start-actions">
            <button className="target go" disabled={loading}
              onClick={() => { if (gaze.status === "ready" || gaze.status === "tracking") setCal(true); else { setWantCal(true); gaze.start(); } }}>
              {loading ? (gaze.progress === "model" ? "Loading model…" : "Starting camera…") : "Start eye tracking"}
            </button>
            <button className="target" onClick={() => { setMode("mouse"); setStarted(true); }}>Use mouse</button>
          </div>
          {gaze.error && <p className="error">{String(gaze.error.message || gaze.error)}</p>}
        </div>
      )}

      {calPreview && <Calibration gaze={PREVIEW_GAZE} active preview={calPreview} lang={lang} setLang={setLang} onDone={() => {}} />}
      <Calibration gaze={gaze} active={cal} lang={lang} setLang={setLang} blinkRef={calBlinkRef}
        onDone={(r) => { setCal(false); if (r) { setCalResult(r); setMode("eyes"); setStarted(true); } }} />

      {debug && (
        <aside className="debug-panel">
          <div><b>Mode</b> {mode} · <b>Grid</b> {grid}×{grid} · <b>Tracker</b> {gaze.status}{gaze.face.found ? ` · face ${Math.round(gaze.face.distance)} cm` : " · no face"}</div>
          <div><b>Quadrant</b> {gaze.quadrant ?? "–"} · <b>Blink</b> {Math.round(gaze.blinkProgress * 100)}%</div>
          {calResult && <div><b>Calibration</b> {calResult.hits}/{calResult.total} quadrants ({calResult.quality}) · {Math.round(calResult.errorPx)} px</div>}
          <div className="keys">M mouse/eyes · G 2×2/3×3 · C calibrate · F fullscreen · R home · D hide</div>
          {log.length > 0 && (
            <table><tbody>
              {log.map((e, i) => <tr key={i}><td>{e.screen}</td><td>{e.choice}</td><td>{(e.ms / 1000).toFixed(1)} s</td><td>{e.mode} {e.grid}×{e.grid}</td></tr>)}
            </tbody></table>
          )}
        </aside>
      )}
    </div>
  );
}
