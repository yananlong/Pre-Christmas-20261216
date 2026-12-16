import { useEffect, useRef, useState } from "react";
import { PRERENDERED } from "../lib/lines.js";
import { toPage } from "../lib/page.js";
import { speak, cue } from "../lib/voice.js";

// Shown under Actions in the main view when the tab can't be used (new tab, settings page…).
export const DEMO_SITES = [
  { url: "https://www.booking.com/", label: "🏨 Booking.com" },
  { url: "https://www.chess.com/play/computer", label: "♟️ Chess.com" },
  { url: "https://web.whatsapp.com/", label: "💬 WhatsApp Web" },
  { url: "https://www.encodeclub.com/", label: "📝 Encode Club" },
];

// Calibration draws on a web page. If setup starts on a new tab, this calm page opens for it.
const SETUP_PAGE = "https://en.wikipedia.org/wiki/Eye_tracking";

// Setup, in the spirit of Apple's setup screens: one idea per screen, one primary button,
// plain words, and no choices that can wait. Once the camera is on, nothing needs a click:
//
//   hello → camera → position (auto) → calibrate (auto) → practice (eyes only) → done
//                                         ↳ retry, only if calibration went badly
//
// API keys, grid size and the demo flows are not part of setup. Keys are asked for the first time
// an agent needs one; grid size lives in the main view.
const PRACTICE_CELL = 3; // bottom right of a 2 × 2
const PRACTICE = [
  { title: "", detail: "", variant: "blank" },
  { title: "", detail: "", variant: "blank" },
  { title: "", detail: "", variant: "blank" },
  { title: "Finish setup", detail: "Look here, then close your eyes" },
];

const LINES = {
  hello: PRERENDERED.welcome,
  camera: "Wink Wink, Nudge Nudge needs your camera to see where you look. The video stays on this computer.",
  position: "Sit about an arm's length from the screen, with light on your face.",
  calibrate: "Follow the black dot on the page with your eyes. Keep your head still.",
  retry: "That was hard to follow. Let's try once more.",
  practice: "Now try it. Look at Finish setup on the page, then close your eyes until the screen flashes.",
  done: "You're all set.",
};

export function Onboarding({ s, update, gaze, ctl, onClose }) {
  const [step, setStep] = useState("hello");
  const [why, setWhy] = useState(null); // retry reason
  const [hint, setHint] = useState(null); // practice nudge
  const primary = useRef(null);

  // Speak each screen once. The words on screen are the transcript, so there is no second copy.
  useEffect(() => { if (!s.muted) speak(LINES[step]); }, [step]); // eslint-disable-line
  // Keyboard and switch users land on the one thing to do.
  useEffect(() => { primary.current?.focus({ preventScroll: true }); }, [step]);

  const later = () => { ctl.setMode("off"); update({ onboarded: true }); onClose(); };

  const begin = () => {
    if (!ctl.pageOk) ctl.openSite(SETUP_PAGE);
    setStep(gaze.status === "tracking" || gaze.status === "ready" ? "position" : "camera");
  };

  const turnOn = async () => { if (await ctl.startCamera()) setStep("position"); };

  // Position: hold in range for a moment and calibration starts by itself (like Face ID framing).
  const inRange = gaze.distance.status === "in-range";
  useEffect(() => {
    if (step !== "position" || !inRange || !ctl.pageOk) return;
    const id = setTimeout(() => setStep("calibrate"), 1600);
    return () => clearTimeout(id);
  }, [step, inRange, ctl.pageOk]);

  // Calibrate: runs on entry. A good or okay result moves on by itself; a poor one offers a retry.
  useEffect(() => {
    if (step !== "calibrate") return;
    let live = true;
    ctl.calibrate().then((r) => {
      if (!live) return;
      if (!r || r.error || r.quality === "poor") { setWhy(r?.error || "poor"); setStep("retry"); return; }
      setTimeout(() => live && setStep("practice"), 900);
    });
    return () => { live = false; };
  }, [step]); // eslint-disable-line

  // Practice: the page shows one real target. Picking it with the eyes finishes setup.
  const pick = useRef(() => {});
  pick.current = (q) => {
    if (q !== PRACTICE_CELL) { setHint("That one is empty. Look at Finish setup, bottom right."); cue("tick"); return; }
    setHint(null);
    toPage("select", { cell: q, tag: "Done" });
    cue("done");
    ctl.holdTour();
    update({ onboarded: true });
    ctl.setMode("control");
    setTimeout(() => setStep("done"), 650);
  };
  useEffect(() => {
    if (step !== "practice") return;
    ctl.setPractice({ grid: 2, labels: PRACTICE, onPick: (q) => pick.current(q) });
    return () => ctl.setPractice(null);
  }, [step]); // eslint-disable-line

  return (
    <section className="ob" data-step={step} aria-live="polite">
      {step === "hello" && (
        <Screen
          art={<img className="ob-mark" src="icons/glance.svg" alt="" />}
          title="Use the web with your eyes"
          body="Look at a choice, then close your eyes for a moment to pick it. Setup takes about a minute."
          action={<button ref={primary} className="btn primary block ob-go" onClick={begin}>Set up</button>}
          link={<button className="ob-link" onClick={later}>Not now</button>}
        />
      )}

      {step === "camera" && (
        <Screen
          art={<CameraArt />}
          title="Turn on the camera"
          body="Wink Wink, Nudge Nudge watches where your eyes point. The video stays on this computer. Nothing is recorded or sent."
          error={ctl.camError ? "The camera wasn't allowed. Turn on camera and choose Allow in the new tab." : gaze.error ? "The camera didn't start. Check that no other app is using it." : null}
          action={<button ref={primary} className="btn primary block ob-go" onClick={turnOn} disabled={gaze.status === "loading"}>{gaze.status === "loading" ? "Starting…" : "Turn on camera"}</button>}
          link={<button className="ob-link" onClick={later}>Set up later</button>}
        />
      )}

      {step === "position" && (
        <Screen
          art={<FaceArt status={gaze.distance.status} ready={inRange && ctl.pageOk} />}
          title={{ "no-face": "Looking for your face", "too-close": "Move back a little", "too-far": "Move a little closer", "in-range": "Hold still" }[gaze.distance.status]}
          body={inRange && !ctl.pageOk ? "Opening a page to calibrate on." : "Sit about an arm's length from the screen, with light on your face."}
          link={<button className="ob-link" onClick={later}>Set up later</button>}
        />
      )}

      {step === "calibrate" && (
        <Screen
          art={<Ring value={ctl.calProgress} done={ctl.calProgress >= 1} />}
          title={ctl.calProgress >= 1 ? "Calibrated" : "Follow the dot"}
          body={ctl.calProgress >= 1 ? "Wink Wink, Nudge Nudge knows where you're looking." : "Watch the black dot on the page as it moves. Keep your head still."}
        />
      )}

      {step === "retry" && (
        <Screen
          art={<Ring value={0} />}
          title="Let's try that again"
          body={why === "face" ? "Wink Wink, Nudge Nudge lost sight of your face. Check the light and sit facing the screen."
            : why === "no-page" ? "This page can't show the dot. Wink Wink, Nudge Nudge will open another one."
            : why === "camera" ? "The camera isn't on yet."
            : "Your eyes were hard to follow. Sit still and watch the dot, not the page."}
          action={<button ref={primary} className="btn primary block ob-go" onClick={() => { if (why === "no-page") ctl.openSite(SETUP_PAGE); setStep(why === "camera" ? "camera" : "position"); }}>Try again</button>}
          link={why === "poor" ? <button className="ob-link" onClick={() => setStep("practice")}>Continue anyway</button> : <button className="ob-link" onClick={later}>Set up later</button>}
        />
      )}

      {step === "practice" && (
        <Screen
          art={<PracticeArt looking={gaze.quadrant} />}
          title="Now try it"
          body={hint || "Look at Finish setup on the page. Then close your eyes until the screen flashes."}
          note="No clicking from here on. Your eyes do it."
        />
      )}

      {step === "done" && (
        <Screen
          art={<DoneArt />}
          title="You're all set"
          body="Your actions are on the page now. Three things to remember:"
          extra={
            <ul className="ob-tips">
              <li><b>Look, then close your eyes</b><span>Picks a choice. Do it again to start it.</span></li>
              <li><b>Blink twice</b><span>Shows or hides the choices.</span></li>
              <li><b>Blink three times</b><span>Say what you want instead.</span></li>
            </ul>
          }
          action={<button ref={primary} className="btn primary block ob-go" onClick={onClose}>Done</button>}
        />
      )}
    </section>
  );
}

function Screen({ art, title, body, note, error, extra, action, link }) {
  return (
    <>
      <div className="ob-art" aria-hidden="true">{art}</div>
      <h1 className="ob-title">{title}</h1>
      <p className="ob-body">{body}</p>
      {extra}
      {error && <p className="ob-error" role="alert">{error}</p>}
      {note && <p className="ob-note">{note}</p>}
      <div className="ob-foot">{action}{link}</div>
    </>
  );
}

// ---- pictures: each one shows the state, so the words can stay short --------------------------

function CameraArt() {
  return (
    <svg viewBox="0 0 120 120" className="ob-svg">
      <rect x="18" y="34" width="84" height="56" rx="10" />
      <circle cx="60" cy="62" r="17" />
      <circle cx="60" cy="62" r="5" className="fill" />
      <rect x="44" y="26" width="32" height="10" rx="3" />
    </svg>
  );
}

// The oval grows when you're too close and shrinks when you're too far, like the camera sees it.
// While you hold in range, the ring fills; when it closes, calibration starts.
function FaceArt({ status, ready }) {
  const scale = { "too-close": 1.18, "too-far": 0.78 }[status] || 1;
  return (
    <svg viewBox="0 0 160 160" className="ob-svg ob-face" data-status={status}>
      <circle cx="80" cy="80" r="72" className="track" />
      <circle cx="80" cy="80" r="72" className="ring" data-on={ready || undefined} pathLength="1" />
      <g style={{ transform: `scale(${scale})`, transformOrigin: "80px 80px" }} className="head">
        <ellipse cx="80" cy="78" rx="34" ry="44" />
        <circle cx="67" cy="72" r="3.5" className="fill" />
        <circle cx="93" cy="72" r="3.5" className="fill" />
      </g>
    </svg>
  );
}

function Ring({ value, done }) {
  return (
    <svg viewBox="0 0 160 160" className="ob-svg ob-ring">
      <circle cx="80" cy="80" r="72" className="track" />
      <circle cx="80" cy="80" r="72" className="ring" pathLength="1" style={{ strokeDashoffset: 1 - value }} />
      {done ? <path d="M58 82 l15 15 l30 -32" className="tick" /> : <circle cx="80" cy="80" r="9" className="fill dot" />}
    </svg>
  );
}

// A small copy of the page grid: where you're looking. The eyes are shut during the blink,
// so there's no fill here either.
function PracticeArt({ looking }) {
  return (
    <div className="ob-mini">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="cell" data-target={i === PRACTICE_CELL || undefined} data-looking={looking === i || undefined}>
          {i === PRACTICE_CELL && <span>Finish setup</span>}
        </div>
      ))}
    </div>
  );
}

function DoneArt() {
  return (
    <svg viewBox="0 0 160 160" className="ob-svg ob-ring">
      <circle cx="80" cy="80" r="72" className="ring" pathLength="1" style={{ strokeDashoffset: 0 }} />
      <path d="M58 82 l15 15 l30 -32" className="tick" />
    </svg>
  );
}
