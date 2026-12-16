import { useEffect, useRef, useState } from "react";
import { CALIBRATION_PLAN, DISTANCE_TOLERANCE } from "react-gaze-tracker";
import { LANGS, saysDone } from "./i18n.js";
import { speak, stopSpeaking, listen } from "./voice.js";

// Same journey and timings as react-gaze-tracker's GazeCalibration, drawn in the app's paper + ink language.
// The fitting logic is untouched: this component only renders what gaze.calibrate(show) asks for.
const SETTLE_MS = 700;   // keep in sync with react-gaze-tracker
const CAPTURE_MS = 900;
const stepStart = (s) => (s.kind === "point" ? s.at : s.from);
const stepEnd = (s) => (s.kind === "point" ? s.at : s.to);
const pct = (n) => `${n * 100}%`;

function Dot({ t, to, ms, phase }) {
  const [pos, setPos] = useState(t);
  useEffect(() => {
    setPos(t);
    if (!to) return;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setPos(to)); });
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
  }, [t.x, t.y, to?.x, to?.y]);
  const moving = !!to && pos === to;
  const validating = phase.startsWith("validate");
  return (
    <div className="cal-dot-wrap" style={{ left: pct(pos.x), top: pct(pos.y), transition: moving ? `left ${ms}ms linear, top ${ms}ms linear` : "none" }}>
      {(phase === "settle" || phase === "validate-settle") && <div className="cal-ring" style={{ animationDuration: `${SETTLE_MS}ms` }} />}
      {phase === "capture" && (
        <svg className="cal-fill" viewBox="0 0 56 56" aria-hidden="true">
          <circle cx="28" cy="28" r="24" className="track" />
          <circle cx="28" cy="28" r="24" className="arc" pathLength="1" style={{ animationDuration: `${CAPTURE_MS}ms` }} />
        </svg>
      )}
      <div className={`cal-dot ${validating ? "check" : ""} ${phase === "travel" ? "travel" : ""}`} />
    </div>
  );
}

function Route({ step, drawing }) {
  return (
    // Percent coordinates in an unscaled SVG: strokes stay in px and pathLength works (a stretched viewBox breaks it).
    <svg className="cal-route" aria-hidden="true">
      {CALIBRATION_PLAN.map((s, i) => {
        if (s.kind === "point") return null;
        const a = stepStart(s), b = stepEnd(s);
        const done = i < step, now = i === step;
        const common = { x1: pct(a.x), y1: pct(a.y), x2: pct(b.x), y2: pct(b.y), strokeLinecap: "round" };
        return (
          <g key={i}>
            <line {...common} className="leg" />
            {(done || (now && drawing)) && (
              <line {...common} className={`leg-done ${now && drawing ? "drawing" : ""}`} pathLength="1"
                style={now && drawing ? { animationDuration: `${s.ms}ms` } : undefined} />
            )}
          </g>
        );
      })}
    </svg>
  );
}

const caption = (T, phase, kind) => {
  if (phase.startsWith("validate")) return T.c.check;
  if (phase === "fitting") return T.c.fit;
  if (phase === "travel") return T.c.travel;
  if (phase === "trace") return T.c.trace;
  if (phase === "capture") return T.c.capture;
  return kind === "path" ? T.c.pathReady : T.c.pointReady;
};

const store = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v === "1"; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, v ? "1" : "0"); } catch { /* ignore */ } };
const SIDE = 0.35; // "looking left / right" = gaze in the outer 35% of the screen width

const ARROW_L = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>;
const ARROW_R = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>;

/** A large on/off row (the carer sets these with the mouse before calibrating). */
function Toggle({ on, onChange, children }) {
  return (
    <button className={`cal-opt ${on ? "on" : ""}`} role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></i>
      <span>{children}</span>
    </button>
  );
}

/** Stand-in states for ?cal=intro|route|result, so the calibration screens can be reviewed without a camera. */
export const CAL_PREVIEW = {
  intro: { step: "intro" },
  route: { step: "running", target: { t: { x: 0.92, y: 0.1 }, phase: "trace", info: { step: 4, steps: CALIBRATION_PLAN.length, to: { x: 0.92, y: 0.9 }, ms: 1800 } } },
  result: {
    step: "result",
    result: {
      hits: 3, total: 4, quality: "ok", errorPx: 140, samples: 0,
      perPoint: [
        { target: { x: 0.75, y: 0.75 }, quadrant: 3, got: 3, gotPoint: { x: 0.7, y: 0.69 } },
        { target: { x: 0.25, y: 0.25 }, quadrant: 0, got: 0, gotPoint: { x: 0.31, y: 0.3 } },
        { target: { x: 0.75, y: 0.25 }, quadrant: 1, got: 1, gotPoint: { x: 0.69, y: 0.33 } },
        { target: { x: 0.25, y: 0.75 }, quadrant: 2, got: 3, gotPoint: { x: 0.53, y: 0.7 } },
      ],
    },
  },
};

export function Calibration({ gaze, active, onDone, preview, lang = "en", setLang, blinkRef }) {
  const T = LANGS[lang];
  const [voiceOn, setVoiceOn] = useState(() => store("glance-voice", true));
  const [blinkOn, setBlinkOn] = useState(() => store("glance-blinkfinish", true));
  const [heard, setHeard] = useState("");
  const [step, setStep] = useState(preview?.step ?? "intro");
  const [target, setTarget] = useState(preview?.target ?? { t: null, phase: "settle", info: undefined });
  const [result, setResult] = useState(preview?.result ?? null);
  const [err, setErr] = useState("");
  const [n, setN] = useState(0);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => { if (active && !preview) { setStep("intro"); setResult(null); setErr(""); } }, [active, preview]);

  const gazeNow = useRef(gaze); gazeNow.current = gaze;
  const finish = useRef(() => {}); finish.current = () => onDone?.(result);

  // Result screen: finish by saying "done" (Voxtral STT) or by looking left/right and blinking.
  const onResult = step === "result" && !!result && !preview;
  useEffect(() => {
    if (!onResult) return;
    let ear = null, dead = false;
    if (voiceOn) {
      speak(T.speakResult, lang);
      // Wait for the prompt to be spoken before listening, so it doesn't hear itself.
      const t = setTimeout(async () => {
        try {
          ear = await listen({ lang: T.stt, onText: (txt) => { setHeard(txt); if (saysDone(txt, lang)) { finish.current(); return true; } return false; } });
          if (dead) ear.stop();
        } catch { /* microphone denied or no server: the blink and the buttons still work */ }
      }, 5500);
      var cancel = () => clearTimeout(t);
    }
    return () => { dead = true; cancel?.(); ear?.stop(); stopSpeaking(); };
  }, [onResult, voiceOn, lang]);

  useEffect(() => {
    if (!blinkRef) return;
    blinkRef.current = onResult && blinkOn ? () => {
      const g = gazeNow.current.gaze;
      if (g && (g.x < SIDE || g.x > 1 - SIDE)) finish.current();
    } : null;
    return () => { blinkRef.current = null; };
  }, [onResult, blinkOn]);

  const run = async () => {
    setErr("");
    setStep("running");
    if (!(await gaze.waitForFace())) { setErr(T.noCam); setStep("intro"); return; }
    try {
      const r = await gaze.calibrate((t, phase, info) => { if (!live.current) return; setTarget({ t, phase, info }); setN((x) => x + 1); });
      if (!live.current) return;
      setResult(r); setStep("result");
    } catch (e) { setErr(e.message); setStep("intro"); }
  };

  if (!active) return null;

  if (step === "intro") {
    const dist = gaze.face.distance;
    const distOk = dist > 80 && dist < 125; // about 1 m works best
    return (
      <div className="cal" role="dialog" aria-label={T.title}>
        <div className="cal-intro">
          {setLang && (
            <div className="cal-langs" role="group" aria-label="Language">
              {Object.entries(LANGS).map(([k, l]) => (
                <button key={k} className={`cal-lang ${k === lang ? "on" : ""}`} aria-pressed={k === lang} onClick={() => setLang(k)}>{l.name}</button>
              ))}
            </div>
          )}
          <h1>{T.title}</h1>
          <p>{T.intro}</p>
          <ul className="cal-checks">
            <li className={gaze.face.found ? "ok" : ""}>{gaze.face.found ? T.face : T.noFace}</li>
            <li className={dist && distOk ? "ok" : ""}>
              {!dist ? `${T.distance}: ~100 cm` : distOk ? T.cm(Math.round(dist)) : dist <= 80 ? T.back : T.closer}
            </li>
          </ul>
          <div className="cal-opts">
            <Toggle on={voiceOn} onChange={(v) => { setVoiceOn(v); save("glance-voice", v); }}>{T.optVoice}</Toggle>
            <Toggle on={blinkOn} onChange={(v) => { setBlinkOn(v); save("glance-blinkfinish", v); }}>{T.optBlink}</Toggle>
          </div>
          {err && <p className="cal-err">{err}</p>}
          <div className="cal-actions">
            <button className="target go" onClick={run}>{T.start}</button>
            <button className="target" onClick={() => onDone?.(null)}>{T.cancel}</button>
          </div>
        </div>
      </div>
    );
  }

  if (step === "result" && result) {
    const title = T[result.quality];
    const g = gaze.gaze, side = g && (g.x < SIDE ? "left" : g.x > 1 - SIDE ? "right" : null);
    const live = gaze.gaze;
    return (
      <div className="cal" role="dialog" aria-label={T.done}>
        <div className="cal-map" aria-hidden="true">
          <svg>
            <line x1="50%" y1="0" x2="50%" y2="100%" className="mid" />
            <line x1="0" y1="50%" x2="100%" y2="50%" className="mid" />
            {result.perPoint.map((p, i) => p.gotPoint && (
              <line key={i} x1={pct(p.target.x)} y1={pct(p.target.y)} x2={pct(p.gotPoint.x)} y2={pct(p.gotPoint.y)}
                className={p.got === p.quadrant ? "miss-ok" : "miss-bad"} />
            ))}
          </svg>
          {result.perPoint.map((p, i) => (
            <div key={i}>
              <div className="res-target" style={{ left: pct(p.target.x), top: pct(p.target.y) }} />
              {p.gotPoint && <div className={`res-got ${p.got === p.quadrant ? "" : "bad"}`} style={{ left: pct(p.gotPoint.x), top: pct(p.gotPoint.y) }} />}
            </div>
          ))}
          {live && <div className="res-live" style={{ left: pct(live.x), top: pct(live.y) }} />}
        </div>
        {blinkOn && ["left", "right"].map((e) => (
          <div key={e} className={`cal-edge ${e} ${side === e ? "on" : ""}`} aria-hidden="true">
            <span className="cal-edge-arrow">{e === "left" ? ARROW_L : ARROW_R}</span>
            <i style={{ height: `${side === e ? gaze.blinkProgress * 100 : 0}%` }} />
          </div>
        ))}
        <div className="cal-result">
          <h1>{title}</h1>
          <p>{T.right(result.hits, result.total)}</p>
          {(voiceOn || blinkOn) && (
            <p className="cal-hint">
              {voiceOn && blinkOn ? T.hint : voiceOn ? T.hint.split(",")[0] : T.optBlink}
              {heard && voiceOn && <span className="cal-heard">“{heard.trim()}”</span>}
            </p>
          )}
          <div className="cal-actions">
            <button className="target go" onClick={() => onDone?.(result)}>{result.quality === "poor" ? T.useAnyway : T.done}</button>
            <button className="target" onClick={run}>{T.again}</button>
          </div>
        </div>
      </div>
    );
  }

  const { phase, info, t } = target;
  const validating = phase.startsWith("validate");
  const cur = info ? CALIBRATION_PLAN[Math.min(info.step, CALIBRATION_PLAN.length - 1)] : null;
  const progress = !info ? 0 : validating || phase === "fitting" ? 1 : (info.step + (phase === "trace" || phase === "capture" ? 0.5 : 0)) / info.steps;
  return (
    <div className="cal" role="dialog" aria-label={T.title}>
      {!validating && phase !== "fitting" && <Route step={info?.step ?? 0} drawing={phase === "trace"} />}
      {!validating && phase !== "fitting" && CALIBRATION_PLAN.map((s, i) => s.kind === "point" && (
        <div key={i} className={`cal-stop ${info && i < info.step ? "done" : ""}`} style={{ left: pct(s.at.x), top: pct(s.at.y) }} />
      ))}
      {t ? (
        <Dot key={n} t={t} to={phase === "trace" || phase === "travel" ? info?.to : undefined} ms={info?.ms} phase={phase} />
      ) : <div className="cal-fitting">{T.c.fit}</div>}
      <div className="cal-caption">
        <div aria-live="polite">{caption(T, phase, cur?.kind ?? null)}</div>
        <div className="cal-progress"><i style={{ width: `${Math.round(progress * 100)}%` }} /></div>
      </div>
    </div>
  );
}

/** Minimal head-distance meter: a needle in a band around the distance you calibrated at. Words only when you drift. */
export function DistanceMeter({ distance }) {
  const { status, ratio } = distance;
  const span = 0.45;
  const pos = status === "no-face" ? 0.5 : Math.min(1, Math.max(0, 0.5 + (ratio - 1) / (2 * span)));
  const band = (DISTANCE_TOLERANCE / (2 * span)) * 100;
  const text = { "in-range": "", "too-close": "Move back", "too-far": "Move closer", "no-face": "Can't see you" }[status];
  return (
    <div className={`dist ${status}`} role="meter" aria-label="Head distance" aria-valuetext={text || "Distance good"}>
      <div className="dist-track">
        <span className="dist-band" style={{ left: `${50 - band}%`, width: `${band * 2}%` }} />
        <span className="dist-needle" style={{ left: `${pos * 100}%` }} />
      </div>
      {text && <span className="dist-text">{text}</span>}
    </div>
  );
}
