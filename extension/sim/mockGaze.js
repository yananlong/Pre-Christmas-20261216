// Simulator stand-in for react-gaze-tracker. Same interface as useGaze, but no camera:
// the mouse over the simulated page is where you look, and the Space key is your eyelids.
//   hold Space ≥ 0.6 s  → long blink (selects the tile you look at)
//   tap Space quickly   → a quick blink (two = show/hide menu, three = voice)
// The simulator shell (index.html) owns the input state in window.parent.__sim.
import { useCallback, useEffect, useRef, useState } from "react";

const sim = () => window.parent.__sim;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LONG_MS = 600, TAP_MS = 250, BURST_GAP = 700;
const RATIO = { "too-close": 0.72, "in-range": 1, "too-far": 1.3, "no-face": 0 };

export function useGaze({ grid: grid0 = 2, onSelect, onTripleBlink } = {}) {
  const [status, setStatus] = useState("idle");
  const [progress, setProgress] = useState("");
  const [calibrated, setCalibrated] = useState(false);
  const [grid, setGrid] = useState(grid0);
  const [gaze, setGaze] = useState(null);
  const [quadrant, setQuadrant] = useState(null);
  const [blinkProgress, setBlinkProgress] = useState(0);
  const [blinkCount, setBlinkCount] = useState(0);
  const [distance, setDistance] = useState({ status: "no-face", cm: 0, ref: 100, ratio: 0 });
  const cb = useRef({ onSelect, onTripleBlink }); cb.current = { onSelect, onTripleBlink };
  const gridRef = useRef(grid); gridRef.current = grid;
  const quadRef = useRef(null);

  const start = useCallback(async () => {
    setStatus("loading");
    for (const p of ["face model", "eye model 40%", "eye model 100%"]) { setProgress(p); await sleep(350); }
    setStatus("tracking");
  }, []);

  // Read the simulator's mouse, keys and distance every frame while tracking.
  useEffect(() => {
    if (status !== "tracking") return;
    let raf, holdAt = 0, fired = false, taps = 0, burstTimer = 0;
    const loop = () => {
      const s = sim();
      const st = s.distance;
      setDistance((p) => (p.status === st ? p : { status: st, cm: st === "no-face" ? 0 : 100 / RATIO[st], ref: 100, ratio: RATIO[st] }));
      const g = gridRef.current;
      if (s.mouse && st !== "no-face") {
        const q = Math.min(g - 1, Math.floor(s.mouse.y * g)) * g + Math.min(g - 1, Math.floor(s.mouse.x * g));
        quadRef.current = q;
        setGaze((p) => (p && p.x === s.mouse.x && p.y === s.mouse.y ? p : { x: s.mouse.x, y: s.mouse.y }));
        setQuadrant(q);
      } else { quadRef.current = null; setGaze(null); setQuadrant(null); }
      // Eyelids
      const now = performance.now();
      if (s.space) {
        if (!holdAt) { holdAt = now; fired = false; }
        const p = Math.min(1, (now - holdAt) / LONG_MS);
        if (p >= 1 && !fired) {
          fired = true; setBlinkProgress(0);
          if (quadRef.current != null) cb.current.onSelect?.(quadRef.current);
        } else if (!fired) setBlinkProgress(p);
      } else if (holdAt) {
        const held = now - holdAt; holdAt = 0; setBlinkProgress(0);
        if (held < TAP_MS) {
          taps += 1; setBlinkCount(taps);
          if (taps === 3) { cb.current.onTripleBlink?.(); taps = 0; }
          clearTimeout(burstTimer);
          burstTimer = setTimeout(() => { taps = 0; setBlinkCount(0); }, BURST_GAP);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); clearTimeout(burstTimer); };
  }, [status]);

  const waitForFace = useCallback(async (_ms = 800, timeout = 30_000) => {
    const end = performance.now() + timeout;
    while (performance.now() < end) { if (sim().distance !== "no-face") return true; await sleep(200); }
    return false;
  }, []);

  // A shortened version of the real plan: rest on five points, glide between them, then a quick check.
  const calibrate = useCallback(async (show) => {
    const pts = [{ x: .08, y: .1 }, { x: .92, y: .1 }, { x: .92, y: .9 }, { x: .08, y: .9 }, { x: .5, y: .5 }];
    const steps = pts.length;
    for (let i = 0; i < steps; i++) {
      show(pts[i], "settle", { step: i, steps }); await sleep(500);
      show(pts[i], "capture", { step: i, steps }); await sleep(700);
      if (i < steps - 1) { show(pts[i], i < 3 ? "trace" : "travel", { step: i, steps, to: pts[i + 1], ms: 700 }); await sleep(750); }
    }
    for (const v of [{ x: .25, y: .25 }, { x: .75, y: .25 }, { x: .75, y: .75 }, { x: .25, y: .75 }]) {
      show(v, "validate-settle", { step: 0, steps: 4 }); await sleep(300);
      show(v, "validate-capture", { step: 0, steps: 4 }); await sleep(450);
    }
    show(null, "fitting", { step: steps, steps }); await sleep(400);
    show(null, "settle", { step: steps, steps });
    const quality = sim().calQuality;
    const hits = { good: 9, ok: 7, poor: 4 }[quality];
    setCalibrated(true);
    return { hits, total: 9, quality, samples: 900, errorPx: 40, perPoint: [] };
  }, []);

  const stop = useCallback(() => { setStatus("idle"); setCalibrated(false); }, []);

  return {
    status, progress, error: null, gaze, face: { found: distance.status !== "no-face", distance: distance.cm },
    calibrated, quadrant, grid, setGrid, blinkProgress, blinkCount, selected: null, distance,
    start, calibrate, waitForFace, stop,
  };
}
