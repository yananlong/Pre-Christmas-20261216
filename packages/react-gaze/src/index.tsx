import { TripleBlinkDetector } from "./blinks";
import { selectPreBlinkCell } from "./eyeSelection.js";
import { ReleaseBlinkDetector } from "./releaseBlink.js";
import { openCamera } from "./cameraSession.js";
import { playCellTone } from "./sound";
import { PICK_SOUND_GATE_MS, playConfirm, startBuildUp, stopBuildUp } from "./pickSound";
import { useCallback, useEffect, useRef, useState } from "react";
import { GazeEngine, type StepOut, type TargetFn } from "./engine";
import { convertVideoFrameToImageData } from "./vendor/webeyetrack/utils/misc";
import { OneEuro2D } from "./filter";
import {
  CALIBRATION_PLAN, CALIBRATION_POINTS, VALIDATION_POINTS, laggedTarget, median, cellOf, axisEdges, quadrantOf, scoreValidation, stepEnd, stepStart,
  type CalibrationQuality, type GazePoint, type PlanStep, type GridSize, type PointResult, type Quadrant,
} from "./calibration";

export type { StepOut } from "./engine";
export { OneEuro2D } from "./filter";
export { TripleBlinkDetector, type TripleBlinkOptions } from "./blinks";
export { playCellTone, cellFrequency, cellNote } from "./sound";
export { PICK_SOUND_GATE_MS, playConfirm, startBuildUp, stopBuildUp } from "./pickSound";
export { CALIBRATION_PLAN, CALIBRATION_POINTS, VALIDATION_POINTS, cellOf, axisEdges, cellCentres, quadrantOf, scoreValidation } from "./calibration";
export type { CalibrationQuality, GazePoint, PlanStep, PointResult, Quadrant, GridSize } from "./calibration";

export type GazeStatus = "idle" | "loading" | "ready" | "tracking" | "error";
export const QUADRANT_NAMES = ["top-left", "top-right", "bottom-left", "bottom-right"] as const;
export const CELL_NAMES_3X3 = [
  "top-left", "top", "top-right", "left", "centre", "right", "bottom-left", "bottom", "bottom-right",
] as const;
/** Human name of a cell in the given grid. */
export const cellName = (i: number, grid: GridSize = 2): string => (grid === 3 ? CELL_NAMES_3X3 : QUADRANT_NAMES)[i] ?? String(i);
export interface CalibrationResult {
  /** Held-out quadrant checks the tracker got right (out of `total`). */
  hits: number;
  total: number;
  quality: CalibrationQuality;
  samples: number;
  /** Mean position error on the held-out checks, for information (we only need the quadrant). */
  errorPx: number;
  /** Per held-out check: where the dot was and where the tracker thought you looked (`gotPoint`). */
  perPoint: PointResult[];
  /** Whether at least one validation point produced usable samples. */
  accepted?: boolean;
}
export type DistanceStatus = "no-face" | "too-close" | "in-range" | "too-far";
export interface DistanceInfo {
  status: DistanceStatus;
  /** Estimated camera distance, cm (rough: from face size). 0 when no face. */
  cm: number;
  /** Distance the user calibrated at (or a default before calibration), cm. */
  ref: number;
  /** cm / ref. 1 = exactly where you calibrated. */
  ratio: number;
}
/** Distance (cm) the tracker works best at, and what we compare against before you have calibrated. */
export const DEFAULT_DISTANCE_CM = 100;
/** Allowed deviation from the calibration distance (±). Before calibration, ±25% of 100 cm. */
export const DISTANCE_TOLERANCE = 0.15;
export type CalibrationPhase = "settle" | "capture" | "trace" | "travel" | "validate-settle" | "validate-capture" | "fitting";
/** Extra detail for the calibration UI: which step of the journey, and where the dot is heading. */
export interface CalibrationInfo { step: number; steps: number; to?: GazePoint; ms?: number }
export type CalibrationShow = (target: GazePoint | null, phase: CalibrationPhase, info?: CalibrationInfo) => void;

export interface SmoothingOptions {
  /** One Euro min cutoff (Hz). Lower = steadier at rest. Default 0.5. */
  minCutoff?: number;
  /** One Euro speed coefficient. Higher = less lag on fast moves. Default 0.004. */
  beta?: number;
  /** Cursor ignores moves smaller than this many px (fixation lock). Default 22. */
  deadzonePx?: number;
}

export interface UseGazeOptions {
  /** Called on every smoothed estimate (pixels, viewport coords). */
  onGaze?: (p: { x: number; y: number; fx: number; fy: number; head: [number, number, number] | null }) => void;
  smoothing?: SmoothingOptions;
  /** URL prefix that serves `web/model.json` (BlazeGaze weights). Default: page base URL. */
  modelBaseUrl?: string;
  /** Treat each click as "I am looking here" and refine the fit (drift correction). Default false. */
  clickRefine?: boolean;
  /** Eyes closed this long (ms) counts as a select. Long enough that a natural blink never fires it. Default 400. */
  longBlinkMs?: number;
  /** Wait until the eyes reopen after the hold before selecting. Default false. */
  selectOnRelease?: boolean;
  /** Initial screen grid: 2 (four quadrants, default) or 3 (nine cells). Switch later with `setGrid`. */
  grid?: GridSize;
  /** Play a sound when a long blink selects a cell. Default true. */
  sound?: boolean;
  /**
   * Which sound. "tones" (default): a short sine tone per cell, C major scale from top-left.
   * "pick": a build-up while the eyes stay shut (only once they've been shut longer than a normal blink),
   * peaking as the pick lands, then a confirm click. The design used by the Glance extension and launch film.
   */
  soundStyle?: "tones" | "pick";
  /** Fired on a long blink with the quadrant you were looking at just before closing your eyes. */
  onSelect?: (q: Quadrant, blinkStartedAt?: number) => void;
  /** Fired when three quick blinks are detected in a row (see `TripleBlinkDetector`). Only while calibrated. */
  onTripleBlink?: () => void;
  /** Fired when the eyes reopen after a short blink (one that did not reach `longBlinkMs`), with the cell you were
   *  looking at just before it and how long the eyes were closed. Natural blinks fire it too: count them yourself
   *  (two in quick succession, say) before acting. */
  onBlink?: (q: Quadrant, ms: number) => void;
}

// ---- backend (main thread: MediaPipe cannot start inside an ES-module worker) ------------------------------------------------

interface Backend {
  step(frame: ImageData, ts: number): Promise<StepOut | null>;
  reset(): void;
  begin(x: number, y: number): void;
  end(): Promise<number>;
  beginStream(fn: TargetFn): void;
  endStream(): number;
  fit(): Promise<{ targets: number; samples: number }>;
  refine(x: number, y: number): void;
  dispose(): void;
}

async function createMainBackend(baseUrl: string): Promise<Backend> {
  const e = new GazeEngine();
  await e.init(baseUrl);
  let busy = false;
  return {
    step: async (frame, ts) => {
      if (busy) return null;
      busy = true;
      try { return await e.step(frame, ts); } finally { busy = false; }
    },
    reset: () => e.reset(),
    begin: (x, y) => e.beginCapture(x, y),
    end: async () => e.endCapture(),
    beginStream: (fn) => e.beginStream(fn),
    endStream: () => e.endStream(),
    fit: () => e.fit(),
    refine: (x, y) => { void e.refine(x, y); },
    dispose: () => {},
  };
}

// ---- calibration layout -----------------------------------------------------------------------

const SETTLE_MS = 700;
const CAPTURE_MS = 900;
const LEAD_MS = 500; // dot rests at the start of a line before it moves
const HOP_MS = 450; // quick glide between steps that aren't joined
const LAG_MS = 180; // eyes trail a moving dot by about this much
const MIN_SAMPLES = 5;
const MAX_EXTRA_MS = 2500;
const VALIDATE_SETTLE_MS = 450; // held-out checks are quick: the dot is already near
const VALIDATE_CAPTURE_MS = 450;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- hook -------------------------------------------------------------------------------------

export function useGaze(opts: UseGazeOptions = {}) {
  const { onGaze, smoothing, modelBaseUrl, clickRefine = false } = opts;
  const backend = useRef<Backend | null>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const alive = useRef(false);
  const generation = useRef(0);
  const starting = useRef(false);
  const cb = useRef(onGaze);
  cb.current = onGaze;
  const smoothOpts = useRef(smoothing);
  smoothOpts.current = smoothing;
  const filter = useRef(new OneEuro2D());
  const raw = useRef<{ x: number; y: number; face: boolean; open: boolean; distance: number; collected: number; t: number } | null>(null);
  const calibrating = useRef(false);
  const calibratedRef = useRef(false);
  const fitting = useRef(false);
  const onSelect = useRef(opts.onSelect); onSelect.current = opts.onSelect;
  const onTriple = useRef(opts.onTripleBlink); onTriple.current = opts.onTripleBlink;
  const triple = useRef(new TripleBlinkDetector());
  const [blinkCount, setBlinkCount] = useState(0);
  const onBlink = useRef(opts.onBlink); onBlink.current = opts.onBlink;
  const soundOn = useRef(true); soundOn.current = opts.sound ?? true;
  const pickSounds = useRef(false); pickSounds.current = opts.soundStyle === "pick";
  const longBlinkMs = useRef(opts.longBlinkMs ?? 400); longBlinkMs.current = opts.longBlinkMs ?? 400;
  const selectOnRelease = useRef(opts.selectOnRelease ?? false); selectOnRelease.current = opts.selectOnRelease ?? false;
  const [grid, setGridState] = useState<GridSize>(opts.grid ?? 2);
  const gridRef = useRef<GridSize>(grid);
  const quadRef = useRef<Quadrant | null>(null);
  const quadHist = useRef<{ t: number; q: Quadrant }[]>([]);
  const blink = useRef<{ since: number; last: number; quad: Quadrant | null; fired: boolean; sounding?: boolean } | null>(null);
  const releaseBlink = useRef(new ReleaseBlinkDetector<Quadrant>());
  const releaseSounding = useRef(false);
  const distEma = useRef(0);
  const calDist = useRef<number | null>(null);
  const distSamples = useRef<number[]>([]);

  const [quadrant, setQuadrant] = useState<Quadrant | null>(null);
  const [blinkProgress, setBlinkProgress] = useState(0);
  const [selected, setSelected] = useState<{ quadrant: Quadrant; at: number } | null>(null);
  const [distance, setDistance] = useState<DistanceInfo>({ status: "no-face", cm: 0, ref: DEFAULT_DISTANCE_CM, ratio: 0 });
  const [status, setStatus] = useState<GazeStatus>("idle");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState<Error | null>(null);
  const [gaze, setGaze] = useState<GazePoint | null>(null);
  const [face, setFace] = useState<{ found: boolean; distance: number }>({ found: false, distance: 0 });
  const [calibrated, setCalibrated] = useState(false);

  const handle = useCallback((r: StepOut) => {
    const px = (r.pog[0] + 0.5) * innerWidth;
    const py = (r.pog[1] + 0.5) * innerHeight;
    raw.current = { x: r.pog[0] + 0.5, y: r.pog[1] + 0.5, face: r.face, open: r.open, distance: r.distance, collected: r.collected, t: performance.now() };
    setFace((p) => (p.found === r.face && Math.abs(p.distance - r.distance) < 2 ? p : { found: r.face, distance: r.distance }));

    // Distance tuner: smoothed estimate vs. the distance you calibrated at.
    const now = performance.now();
    if (r.face && r.distance > 0) {
      distEma.current = distEma.current ? distEma.current * 0.85 + r.distance * 0.15 : r.distance;
      const ref = calDist.current ?? DEFAULT_DISTANCE_CM, tol = calDist.current ? DISTANCE_TOLERANCE : 0.25;
      const ratio = distEma.current / ref;
      const st: DistanceStatus = ratio < 1 - tol ? "too-close" : ratio > 1 + tol ? "too-far" : "in-range";
      setDistance((p) => (p.status === st && Math.abs(p.ratio - ratio) < 0.01 ? p : { status: st, cm: distEma.current, ref, ratio }));
    } else {
      distEma.current = 0;
      setDistance((p) => (p.status === "no-face" ? p : { status: "no-face", cm: 0, ref: calDist.current ?? DEFAULT_DISTANCE_CM, ratio: 0 }));
    }

    // Triple blink: three quick blinks. Fed every frame (the detector debounces and resets itself).
    if (!calibrating.current && calibratedRef.current) {
      const fired = triple.current.push(now, r.face, r.open);
      setBlinkCount((c) => (c === triple.current.count ? c : triple.current.count));
      if (fired) onTriple.current?.();
    } else if (triple.current.count) { triple.current.reset(); setBlinkCount(0); }

    // Long blink = select. Only counts when the face is visible and eyes are closed (not a lost face).
    if (!calibrating.current && calibratedRef.current && selectOnRelease.current) {
      const cell = selectPreBlinkCell(quadHist.current, now, quadRef.current);
      const result = releaseBlink.current.step(now, r.face, r.open, cell, longBlinkMs.current);
      if (result.type === "hold") {
        setBlinkProgress((v) => (Math.abs(v - result.progress) > 0.04 || result.progress === 1 ? result.progress : v));
        if (soundOn.current && pickSounds.current && !releaseSounding.current && result.cell !== null && result.duration >= PICK_SOUND_GATE_MS) {
          releaseSounding.current = true;
          startBuildUp(result.thresholdMs - result.duration);
        }
      } else {
        if (releaseSounding.current) stopBuildUp();
        releaseSounding.current = false;
        setBlinkProgress(0);
        if (result.type === "select" && result.cell !== null) {
          setSelected({ quadrant: result.cell, at: Date.now() });
          if (soundOn.current) { if (pickSounds.current) playConfirm(); else playCellTone(result.cell); }
          onSelect.current?.(result.cell, result.since);
        } else if (result.type === "short" && result.cell !== null) {
          onBlink.current?.(result.cell, result.duration);
        }
      }
    } else if (!calibrating.current && calibratedRef.current) {
      if (r.face && !r.open) {
        let bl = blink.current;
        if (!bl || now - bl.last > 400) {
          if (bl?.sounding && !bl.fired) stopBuildUp();
          // Use where you were looking ~250 ms before the lids started to close; they drift as they droop.
          const cell = selectPreBlinkCell(quadHist.current, now, quadRef.current);
          bl = blink.current = { since: now, last: now, quad: cell, fired: false };
        }
        bl.last = now;
        const p = Math.min(1, (now - bl.since) / longBlinkMs.current);
        setBlinkProgress((v) => (Math.abs(v - p) > 0.04 || p === 1 ? p : v));
        // Past an ordinary blink's length, start the build-up, fitted to end as the long blink lands.
        if (soundOn.current && pickSounds.current && !bl.sounding && !bl.fired && bl.quad !== null && now - bl.since >= PICK_SOUND_GATE_MS) {
          bl.sounding = true;
          startBuildUp(longBlinkMs.current - (now - bl.since));
        }
        if (p >= 1 && !bl.fired && bl.quad !== null) {
          bl.fired = true;
          setSelected({ quadrant: bl.quad, at: Date.now() });
          if (soundOn.current) { if (pickSounds.current) playConfirm(); else playCellTone(bl.quad); }
          onSelect.current?.(bl.quad);
        }
      } else if (blink.current) {
        // Eyes open again before the long blink fired: report it as a short blink (a lost face is not a blink).
        const bl = blink.current;
        if (r.face && r.open && !bl.fired && bl.quad !== null) onBlink.current?.(bl.quad, now - bl.since);
        if (bl.sounding && !bl.fired) stopBuildUp();
        blink.current = null; setBlinkProgress(0);
      }
    }

    // Blinks / lost face: hold the last point instead of snapping to (0,0).
    if (!r.open || calibrating.current) return;
    const o = smoothOpts.current ?? {};
    const f = filter.current;
    f.minCutoff = o.minCutoff ?? 0.5;
    f.beta = o.beta ?? 0.004;
    f.deadzone = o.deadzonePx ?? 22;
    const [sx, sy] = f.filter(px, py, r.timestamp * 1000 || performance.now());
    setGaze({ x: sx / innerWidth, y: sy / innerHeight });
    const q = cellOf(sx / innerWidth, sy / innerHeight, gridRef.current, quadRef.current);
    quadHist.current.push({ t: now, q });
    while (quadHist.current.length && quadHist.current[0].t < now - 1500) quadHist.current.shift();
    if (q !== quadRef.current) { quadRef.current = q; setQuadrant(q); }
    cb.current?.({ x: sx, y: sy, fx: sx / innerWidth, fy: sy / innerHeight, head: r.head });
  }, []);

  const start = useCallback(async () => {
    if (backend.current || starting.current) return;
    starting.current = true;
    const current = ++generation.current;
    const isCurrent = () => generation.current === current;
    setStatus("loading"); setError(null);
    try {
      setProgress("camera");
      const camera = await openCamera(navigator.mediaDevices, () => document.createElement("video"), isCurrent);
      if (!camera) return;
      if (!isCurrent()) { camera.stream.getTracks().forEach((track) => track.stop()); return; }
      video.current = camera.video; stream.current = camera.stream;

      setProgress("model");
      const baseUrl = modelBaseUrl ?? new URL(".", document.baseURI).toString();
      const b = await createMainBackend(baseUrl);
      if (!isCurrent()) { b.dispose(); return; }
      backend.current = b;

      alive.current = true;
      const loop = async () => {
        if (!alive.current || !isCurrent()) return;
        const vid = video.current;
        try {
          if (vid && vid.readyState >= 2 && vid.videoWidth && !fitting.current) {
            const r = await b.step(convertVideoFrameToImageData(vid), vid.currentTime);
            if (r && alive.current && isCurrent()) handle(r);
          }
        } catch (e) {
          if (isCurrent()) {
            generation.current++; starting.current = false; calibrating.current = false; fitting.current = false;
            stopInternal(); calibratedRef.current = false; setCalibrated(false);
            setError(e as Error); setStatus("error");
          }
          return;
        }
        if (alive.current && isCurrent()) (vid as any)?.requestVideoFrameCallback ? (vid as any).requestVideoFrameCallback(loop) : requestAnimationFrame(loop);
      };
      loop();
      setProgress("ready");
      setStatus("ready");
    } catch (e) {
      if (!isCurrent()) return;
      stopInternal();
      setError(e as Error); setStatus("error");
    } finally { if (isCurrent()) starting.current = false; }
  }, [handle, modelBaseUrl]);

  const stopInternal = () => {
    alive.current = false;
    backend.current?.dispose(); backend.current = null;
    stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null;
    video.current = null;
  };

  /** Wait until the face has been continuously visible for `ms`. */
  const waitForFace = useCallback(async (ms = 800, timeout = 30_000) => {
    const current = generation.current;
    const t0 = performance.now(); let since = 0;
    while (performance.now() - t0 < timeout) {
      if (generation.current !== current) return false;
      const r = raw.current;
      if (r && r.face && r.open && performance.now() - r.t < 500) { since ||= performance.now(); if (performance.now() - since >= ms) return true; }
      else since = 0;
      await sleep(50);
    }
    return false;
  }, []);

  const captureAt = async (p: GazePoint, show: CalibrationShow, validate: boolean, check: () => void, info?: CalibrationInfo, ready?: Promise<unknown>) => {
    check();
    const b = backend.current!;
    show(p, validate ? "validate-settle" : "settle", info);
    await Promise.all([sleep(validate ? VALIDATE_SETTLE_MS : SETTLE_MS), ready]); // `ready`: the fit, overlapped with the first check
    check();
    show(p, validate ? "validate-capture" : "capture", info);
    if (!validate) b.begin(p.x, p.y);
    const preds: [number, number][] = [];
    const t0 = performance.now(); let n = 0;
    while (true) {
      await sleep(40);
      check();
      const r = raw.current; const el = performance.now() - t0;
      if (r && r.open && performance.now() - r.t < 300) {
        if (validate) preds.push([r.x, r.y]);
        else if (r.distance > 0) distSamples.current.push(r.distance);
        n = validate ? preds.length : r.collected;
      }
      const want = validate ? VALIDATE_CAPTURE_MS : CAPTURE_MS;
      if (el >= want && n >= (validate ? 3 : MIN_SAMPLES)) break;
      if (el >= want + MAX_EXTRA_MS) break;
    }
    if (!validate) await b.end();
    return preds;
  };

  /** Follow the dot along a line, labelling every frame with where the dot was LAG_MS ago. */
  const traceLine = async (s: Extract<PlanStep, { kind: "path" }>, show: CalibrationShow, info: CalibrationInfo, check: () => void) => {
    check();
    const b = backend.current!;
    show(s.from, "settle", info);
    await sleep(LEAD_MS);
    check();
    show(s.from, "trace", { ...info, to: s.to, ms: s.ms });
    const t0 = performance.now();
    b.beginStream((now) => laggedTarget(s, now - t0, LAG_MS));
    while (performance.now() - t0 < s.ms + LAG_MS) {
      await sleep(40);
      check();
      const r = raw.current;
      if (r && r.open && r.distance > 0 && performance.now() - r.t < 300) distSamples.current.push(r.distance);
    }
    b.endStream();
  };

  /**
   * Full calibration: a journey of points and lines (CALIBRATION_PLAN) fitted in one go, then
   * measured on held-out VALIDATION_POINTS. Resolves with the measured accuracy.
   */
  const calibrate = useCallback(
    async (show: CalibrationShow): Promise<CalibrationResult> => {
      const b = backend.current;
      if (!b) throw new Error("Call start() before calibrate()");
      if (calibrating.current) throw new Error("Calibration is already in progress");
      const current = generation.current;
      const check = () => {
        if (generation.current !== current || backend.current !== b) throw new DOMException("Calibration cancelled", "AbortError");
      };
      calibrating.current = true;
      try {
        b.reset(); calibratedRef.current = false; setCalibrated(false);
        distSamples.current = []; calDist.current = null;
        const steps = CALIBRATION_PLAN.length;
        let at: GazePoint | null = null;
        for (let i = 0; i < steps; i++) {
          check();
          const st = CALIBRATION_PLAN[i], info = { step: i, steps };
          const a = stepStart(st);
          if (at && Math.hypot(at.x - a.x, at.y - a.y) > 1e-6) {
            show(at, "travel", { ...info, to: a, ms: HOP_MS });
            await sleep(HOP_MS);
            check();
          }
          if (st.kind === "point") await captureAt(st.at, show, false, check, info);
          else await traceLine(st, show, info, check);
          at = stepEnd(st);
        }
        // Fit while the first check dot is already on screen, so there is no "Fitting…" dead time.
        // The tracking loop pauses so the fit gets the whole main thread, and resumes when it is done.
        fitting.current = true;
        const t0 = performance.now();
        const fitP = new Promise<{ targets: number; samples: number }>((res, rej) => {
          setTimeout(() => {
            try { check(); } catch (error) { rej(error); return; }
            b.fit().then(res, rej).finally(() => { if (generation.current === current) fitting.current = false; });
          }, 50); // let the dot paint first
        });
        void fitP.catch(() => {}); // cancellation can finish the capture before the fit settles
        filter.current.reset();
        const preds: [number, number][][] = [];
        for (const [i, p] of VALIDATION_POINTS.entries()) preds.push(await captureAt(p, show, true, check, { step: steps, steps }, i === 0 ? fitP : undefined));
        const fit = await fitP;
        check();
        console.debug(`[react-gaze] fit: ${fit.samples} frames, ${Math.round(performance.now() - t0)} ms (incl. first check dot)`);
        show(null, "fitting", { step: steps, steps });
        const sc = scoreValidation(VALIDATION_POINTS, preds, innerWidth, innerHeight);
        const { hits, quality, errorPx, perPoint, accepted } = sc;
        if (distSamples.current.length) calDist.current = median(distSamples.current);
        distEma.current = 0;
        quadRef.current = null; quadHist.current = [];
        calibratedRef.current = accepted; setCalibrated(accepted);
        setStatus(accepted ? "tracking" : "ready");
        return { hits, total: perPoint.length, quality, samples: fit.samples, errorPx, perPoint, accepted };
      } finally {
        if (generation.current === current) { calibrating.current = false; show(null, "fitting"); }
      }
    }, []);

  useEffect(() => {
    if (!clickRefine) return;
    const h = (e: MouseEvent) => { if (calibratedRef.current) backend.current?.refine(e.clientX / innerWidth, e.clientY / innerHeight); };
    addEventListener("click", h);
    return () => removeEventListener("click", h);
  }, [clickRefine]);

  const setGrid = useCallback((g: GridSize) => {
    gridRef.current = g; setGridState(g);
    quadRef.current = null; quadHist.current = []; blink.current = null;
    releaseBlink.current.reset(); releaseSounding.current = false; stopBuildUp();
    setQuadrant(null); setBlinkProgress(0); setSelected(null);
  }, []);

  const stop = useCallback(() => {
    generation.current++; starting.current = false; calibrating.current = false; fitting.current = false;
    stopInternal();
    setStatus("idle"); setGaze(null); setCalibrated(false); calibratedRef.current = false; raw.current = null;
    setQuadrant(null); quadRef.current = null; blink.current = null; setBlinkProgress(0); setSelected(null);
    releaseBlink.current.reset(); releaseSounding.current = false; stopBuildUp();
    calDist.current = null; distEma.current = 0; setDistance({ status: "no-face", cm: 0, ref: DEFAULT_DISTANCE_CM, ratio: 0 });
    setFace({ found: false, distance: 0 });
  }, []);
  useEffect(() => stop, [stop]);

  return { status, progress, error, gaze, face, calibrated, quadrant, grid, setGrid, blinkProgress, blinkCount, selected, distance, start, calibrate, waitForFace, stop };
}

// ---- calibration UI ---------------------------------------------------------------------------

type Step = "intro" | "running" | "fitting" | "result";
const overlay: React.CSSProperties = {
  position: "fixed", inset: 0, background: "rgba(15,23,42,.94)", zIndex: 2147483647, color: "#e2e8f0",
  font: "16px/1.5 system-ui, sans-serif",
};
const btn: React.CSSProperties = {
  font: "inherit", padding: "10px 22px", borderRadius: 8, border: "1px solid #64748b",
  background: "#1e293b", color: "#f1f5f9", cursor: "pointer", marginRight: 10,
};

const GREEN = "#22e06b", AMBER = "#fbbf24", SKY = "#38bdf8";
const pct = (n: number) => `${n * 100}%`;
const CSS = `
@keyframes gazeShrink{from{transform:scale(1)}to{transform:scale(.3)}}
@keyframes gazeDraw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes gazeFill{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes gazePulse{0%,100%{transform:scale(1);opacity:.9}50%{transform:scale(1.5);opacity:.4}}
@media (prefers-reduced-motion: reduce){.gaze-anim{animation-duration:1ms !important}}
`;

/** The dot: glides to `info.to` over `info.ms` when the phase asks for it, otherwise sits at `t`. */
function Dot({ t, to, ms, color, ring, captureMs, glow }: { t: GazePoint; to?: GazePoint; ms?: number; color: string; ring?: string; captureMs?: number; glow?: boolean }) {
  const [pos, setPos] = useState(t);
  useEffect(() => {
    setPos(t);
    if (!to) return;
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => setPos(to)); });
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
  }, [t.x, t.y, to?.x, to?.y]);
  const moving = !!to && pos === to;
  return (
    <div style={{
      position: "absolute", left: pct(pos.x), top: pct(pos.y), width: 0, height: 0,
      transition: moving ? `left ${ms}ms linear, top ${ms}ms linear` : "none",
    }}>
      {ring && <div className="gaze-anim" style={{
        position: "absolute", width: 110, height: 110, margin: -55, borderRadius: "50%", border: `5px solid ${ring}`, opacity: 0.95,
        boxShadow: `0 0 18px ${ring}`,
        animation: `gazeShrink ${SETTLE_MS}ms ease-out forwards`,
      }} />}
      {captureMs && (
        <svg width={76} height={76} style={{ position: "absolute", left: -38, top: -38, transform: "rotate(-90deg)" }}>
          <circle cx={38} cy={38} r={33} fill="none" stroke="rgba(255,255,255,.3)" strokeWidth={6} />
          <circle className="gaze-anim" cx={38} cy={38} r={33} fill="none" stroke={GREEN} strokeWidth={6} strokeLinecap="round"
            pathLength={1} strokeDasharray={1} style={{ animation: `gazeFill ${captureMs}ms linear forwards` }} />
        </svg>
      )}
      <div style={{
        position: "absolute", width: 30, height: 30, margin: -15, borderRadius: "50%", background: color,
        border: "4px solid #fff", boxSizing: "border-box",
        boxShadow: `0 0 0 3px rgba(0,0,0,.55), 0 0 ${glow ? 28 : 16}px ${glow ? 8 : 3}px ${color}`, transition: "background .15s",
      }}>
        <div style={{ position: "absolute", left: "50%", top: "50%", width: 6, height: 6, margin: -3, borderRadius: "50%", background: "#0f172a" }} />
      </div>
    </div>
  );
}

/** Faint route preview, completed legs in green, and the leg being traced drawing itself. */
function Route({ plan, step, drawing }: { plan: PlanStep[]; step: number; drawing: boolean }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      {plan.map((s, i) => {
        const a = stepStart(s), b = stepEnd(s);
        const done = i < step, now = i === step;
        if (s.kind === "point") return null;
        const common = { x1: a.x * 100, y1: a.y * 100, x2: b.x * 100, y2: b.y * 100, vectorEffect: "non-scaling-stroke" as const, strokeLinecap: "round" as const };
        return (
          <g key={i}>
            <line {...common} stroke={now ? "rgba(251,191,36,.9)" : "rgba(226,232,240,.5)"} strokeWidth={now ? 5 : 3} strokeDasharray="3 9" />
            {(done || (now && drawing)) && (
              <line {...common} className="gaze-anim" stroke={GREEN} strokeWidth={10} opacity={0.95} pathLength={1}
                strokeDasharray={1} strokeDashoffset={done ? 0 : 1}
                style={now && drawing ? { animation: `gazeDraw ${s.ms}ms linear forwards` } : undefined} />
            )}
          </g>
        );
      })}
    </svg>
  );
}

function captionFor(phase: CalibrationPhase, kind: PlanStep["kind"] | null): string {
  if (phase.startsWith("validate")) return "Quick check: look at the blue dot";
  if (phase === "fitting") return "Fitting…";
  if (phase === "travel") return "Keep following the dot…";
  if (phase === "trace") return "Follow the dot along the line";
  if (phase === "capture") return "Hold your gaze right on it";
  return kind === "path" ? "Get ready to follow the dot" : "Look at the dot";
}

/** Where the tracker thought you were looking at each check, against where the dot was, plus a live gaze point. */
function ResultMap({ result, live }: { result: CalibrationResult; live: GazePoint | null }) {
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0 }}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
        <line x1={50} y1={0} x2={50} y2={100} stroke="rgba(148,163,184,.25)" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="4 6" />
        <line x1={0} y1={50} x2={100} y2={50} stroke="rgba(148,163,184,.25)" strokeWidth={1} vectorEffect="non-scaling-stroke" strokeDasharray="4 6" />
        {result.perPoint.map((p, i) => p.gotPoint && (
          <line key={i} x1={p.target.x * 100} y1={p.target.y * 100} x2={p.gotPoint.x * 100} y2={p.gotPoint.y * 100}
            stroke={p.got === p.quadrant ? GREEN : "#f87171"} strokeWidth={4} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {result.perPoint.map((p, i) => (
        <div key={i}>
          <div style={{ position: "absolute", left: pct(p.target.x), top: pct(p.target.y), width: 40, height: 40, margin: -20, borderRadius: "50%", border: `5px solid ${SKY}`, boxShadow: "0 0 10px rgba(56,189,248,.7)" }} />
          {p.gotPoint && (
            <div title="where the tracker thought you looked" style={{
              position: "absolute", left: pct(p.gotPoint.x), top: pct(p.gotPoint.y), width: 24, height: 24, margin: -12, borderRadius: "50%", border: "3px solid #fff", boxSizing: "border-box",
              background: p.got === p.quadrant ? GREEN : "#f87171",
            }} />
          )}
        </div>
      ))}
      {live && (
        <div style={{ position: "absolute", left: pct(live.x), top: pct(live.y), width: 0, height: 0, transition: "left .08s linear, top .08s linear" }}>
          <div className="gaze-anim" style={{ position: "absolute", width: 64, height: 64, margin: -32, borderRadius: "50%", background: "rgba(250,204,21,.4)", animation: "gazePulse 1.4s ease-in-out infinite" }} />
          <div style={{ position: "absolute", width: 28, height: 28, margin: -14, borderRadius: "50%", background: "#facc15", border: "4px solid #fff", boxSizing: "border-box", boxShadow: "0 0 0 3px rgba(0,0,0,.5), 0 0 18px #facc15" }} />
        </div>
      )}
    </div>
  );
}

/**
 * Full-screen guided calibration: a pre-flight check, then a journey of dots and lines across the whole
 * screen (the route is drawn up front and fills in green as you go), a few held-out checks, and a result
 * screen that shows where the tracker thinks you are looking. Renders nothing until `active`.
 */
export function GazeCalibration({
  gaze, active, onDone, autoStart = false, onCancel, phone = false,
}: { gaze: Pick<ReturnType<typeof useGaze>, "calibrate" | "face" | "waitForFace"> & Partial<Pick<ReturnType<typeof useGaze>, "gaze">>; active: boolean; onDone?: (r: CalibrationResult | null) => void; autoStart?: boolean; onCancel?: () => void; phone?: boolean }) {
  const [step, setStep] = useState<Step>("intro");
  const [target, setTarget] = useState<{ t: GazePoint | null; phase: CalibrationPhase; info?: CalibrationInfo }>({ t: null, phase: "settle" });
  const [result, setResult] = useState<CalibrationResult | null>(null);
  const [err, setErr] = useState("");
  const [n, setN] = useState(0);
  const live = useRef(true);
  const runId = useRef(0);
  const runRef = useRef<() => void>(() => {});
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => {
    if (!active) return;
    setStep("intro"); setResult(null); setErr("");
    const timer = autoStart ? setTimeout(() => runRef.current(), 0) : null;
    return () => { runId.current++; if (timer !== null) clearTimeout(timer); };
  }, [active, autoStart]);

  const run = async () => {
    const id = ++runId.current;
    setErr("");
    setStep("running");
    const faceReady = await gaze.waitForFace(800, phone ? 10_000 : 30_000);
    if (!live.current || id !== runId.current) return;
    if (!faceReady) { setErr("I can't see your face — check the camera and lighting."); setStep("intro"); return; }
    try {
      const r = await gaze.calibrate((t, phase, info) => { if (!live.current || id !== runId.current) return; setTarget({ t, phase, info }); setN((x) => x + 1); });
      if (!live.current || id !== runId.current) return;
      setResult(r); setStep("result");
    } catch (e) { if (live.current && id === runId.current) { setErr((e as Error).message); setStep("intro"); } }
  };
  runRef.current = () => { void run(); };
  const cancel = () => { runId.current++; if (onCancel) onCancel(); else onDone?.(null); };

  if (!active) return null;
  const dist = gaze.face.distance;

  if (step === "intro") {
    const tips = [
      [gaze.face.found, gaze.face.found ? "Face detected" : "No face detected — look at the camera"],
      ...(!phone ? [[dist > 80 && dist < 125, dist ? `Distance about ${Math.round(dist)} cm ${dist <= 80 ? "— move back, about 1 m is best" : dist >= 125 ? "— move a little closer" : "(good, about 1 m)"}` : "Distance: waiting for face (sit about 1 m away)"] as const] : []),
    ] as const;
    return (
      <div style={{ ...overlay, overflowY: "auto" }} role="dialog" aria-label="Eye tracking calibration">
        <div style={{ maxWidth: 560, margin: phone ? "12px auto" : "10vh auto", padding: 24 }}>
          <h2 style={{ marginTop: 0 }}>Calibrate eye tracking</h2>
          <ul style={{ paddingLeft: 20 }}>
            <li>Sit comfortably with your face centred and keep your head fairly still.</li>
            <li>Light should fall on your face, not come from behind you.</li>
            <li><b>Glasses:</b> keep them on, tilt the screen slightly or move lights so you don’t see a reflection of the screen in the lenses.</li>
            <li>Follow the dot with your eyes only. It rests on a point, then travels along lines across the screen, and the route turns green as you go (about 40 s). Four quick checks finish it.</li>
          </ul>
          {tips.map(([ok, text], i) => <div key={i} style={{ color: ok ? "#86efac" : "#fcd34d" }}>{ok ? "✓" : "•"} {text}</div>)}
          {err && <p style={{ color: "#fca5a5" }}>{err}</p>}
          <p style={{ marginTop: 24 }}>
            <button style={{ ...btn, background: "#2563eb", borderColor: "#2563eb" }} onClick={run}>Start</button>
            <button style={btn} onClick={cancel}>Cancel</button>
          </p>
        </div>
      </div>
    );
  }
  if (step === "result" && result) {
    const color = { good: "#86efac", ok: "#fcd34d", poor: "#fca5a5" }[result.quality];
    const liveGaze = gaze.gaze ?? null;
    const usable = result.accepted ?? result.perPoint.some((point) => point.gotPoint !== null);
    return (
      <div style={{ ...overlay, background: "rgba(15,23,42,.9)", overflowY: "auto" }} role="dialog" aria-label="Calibration result">
        <style>{CSS}</style>
        <ResultMap result={result} live={liveGaze} />
        <div style={{ position: "relative", maxWidth: 520, margin: phone ? "16px auto" : "14vh auto 0", padding: 24, background: "rgba(15,23,42,.88)", borderRadius: 16, boxShadow: "0 8px 40px rgba(0,0,0,.45)" }}>
          <h2 style={{ marginTop: 0 }}>Calibration {result.quality === "poor" ? "needs another go" : "done"}</h2>
          <p style={{ color }}>
            Picked the right quadrant {result.hits} of {result.total} times — <b>{result.quality}</b>
            {Number.isFinite(result.errorPx) && <> · average miss about {Math.round(result.errorPx)} px</>}
          </p>
          <p style={{ fontSize: 14, opacity: 0.85, marginBottom: 6 }}>
            <span style={{ color: SKY }}>○</span> where the check dot was · <span style={{ color: GREEN }}>●</span> where the tracker thought you looked · <span style={{ color: "#facc15" }}>●</span> <b>your gaze right now</b> — look around to try it.
          </p>
          <p style={{ fontSize: 14, opacity: 0.85, marginTop: 0 }}>Keep a similar position and distance while you use Wink Wink, Nudge Nudge.</p>
          {result.quality === "poor" && <p>Try again with your head still, more even lighting, and no glare on your glasses.</p>}
          {!usable && <p role="alert">No usable eye data was found. Please recalibrate before continuing.</p>}
          <p style={{ marginBottom: 0 }}>
            <button style={{ ...btn, background: "#2563eb", borderColor: "#2563eb", opacity: usable ? 1 : .5 }} disabled={!usable} onClick={() => onDone?.(result)}>{result.quality === "poor" ? "Use anyway" : "Done"}</button>
            <button style={btn} onClick={run}>Recalibrate</button>
          </p>
        </div>
      </div>
    );
  }
  const { phase, info, t } = target;
  const validating = phase.startsWith("validate");
  const cur = info ? CALIBRATION_PLAN[Math.min(info.step, CALIBRATION_PLAN.length - 1)] : null;
  const progress = !info ? 0 : validating || phase === "fitting" ? 1 : (info.step + (phase === "trace" || phase === "capture" ? 0.5 : 0)) / info.steps;
  const color = validating ? SKY : phase === "capture" ? GREEN : AMBER;
  return (
    <div style={overlay} role="dialog" aria-label="Eye tracking calibration in progress">
      <style>{CSS}</style>
      {onCancel && <button style={{ ...btn, position: "absolute", right: 8, top: 8, zIndex: 2 }} onClick={cancel}>Cancel</button>}
      {!validating && phase !== "fitting" && <Route plan={CALIBRATION_PLAN} step={info?.step ?? 0} drawing={phase === "trace"} />}
      {/* Corner / point stops: faint until reached, green once done. */}
      {!validating && phase !== "fitting" && CALIBRATION_PLAN.map((s, i) => s.kind === "point" && (
        <div key={i} style={{
          position: "absolute", left: pct(s.at.x), top: pct(s.at.y), width: 24, height: 24, margin: -12, borderRadius: "50%", boxSizing: "border-box",
          background: info && i < info.step ? GREEN : "rgba(226,232,240,.35)", border: "3px solid " + (info && i < info.step ? "#fff" : "rgba(226,232,240,.85)"), transition: "background .3s",
        }} />
      ))}
      {t ? (
        <Dot
          key={`${n}`} t={t} to={phase === "trace" || phase === "travel" ? info?.to : undefined} ms={info?.ms}
          color={phase === "travel" ? "#fbbf24" : color} glow={phase === "trace"}
          ring={phase === "settle" || phase === "validate-settle" ? (validating ? SKY : AMBER) : undefined}
          captureMs={phase === "capture" ? CAPTURE_MS : undefined}
        />
      ) : <div style={{ textAlign: "center", marginTop: "45vh" }}>Fitting…</div>}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 28, textAlign: "center", pointerEvents: "none" }}>
        <div aria-live="polite" style={{ fontWeight: 700, fontSize: 20 }}>{captionFor(phase, cur?.kind ?? null)}</div>
        <div style={{ margin: "10px auto 0", width: "min(320px, 70vw)", height: 10, borderRadius: 5, background: "rgba(148,163,184,.3)" }}>
          <div style={{ width: `${Math.round(progress * 100)}%`, height: "100%", borderRadius: 5, background: validating ? SKY : GREEN, transition: "width .4s" }} />
        </div>
      </div>
    </div>
  );
}

// ---- distance tuner + quadrant highlight ------------------------------------------------------

const TUNER_COLORS: Record<DistanceStatus, string> = { "in-range": "#22c55e", "too-close": "#f59e0b", "too-far": "#f59e0b", "no-face": "#94a3b8" };
const TUNER_TEXT: Record<DistanceStatus, string> = {
  "in-range": "Distance just right", "too-close": "Too close — move back", "too-far": "Too far — move closer", "no-face": "No face detected",
};

/**
 * Violin-tuner style head-distance gauge, pinned to the top of the screen. The green band is the
 * range around the distance you calibrated at; the needle is where you are now.
 */
export function DistanceTuner({ gaze }: { gaze: Pick<ReturnType<typeof useGaze>, "distance"> }) {
  const { status, ratio } = gaze.distance;
  const tol = DISTANCE_TOLERANCE;
  const span = 0.45; // gauge covers ratio 1 ± span
  const pos = status === "no-face" ? 0.5 : Math.min(1, Math.max(0, 0.5 + (ratio - 1) / (2 * span)));
  const band = (tol / (2 * span)) * 100; // half-width of green band, % of gauge
  const color = TUNER_COLORS[status];
  return (
    <div
      role="meter" aria-label="Head distance" aria-valuemin={1 - span} aria-valuemax={1 + span} aria-valuenow={status === "no-face" ? undefined : ratio}
      aria-valuetext={TUNER_TEXT[status]}
      style={{
        position: "fixed", top: 12, left: "50%", transform: "translateX(-50%)", width: "min(360px, 90vw)", zIndex: 2147483647,
        pointerEvents: "none", font: "600 14px/1.3 system-ui, sans-serif", textAlign: "center", color: "#f8fafc",
        background: "rgba(15,23,42,.88)", borderRadius: 12, padding: "8px 14px 10px", boxShadow: "0 2px 12px rgba(0,0,0,.3)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, fontWeight: 500, opacity: 0.75 }}>
        <span>too close</span><span>in range</span><span>too far</span>
      </div>
      <div style={{ position: "relative", height: 18, margin: "4px 0 6px" }}>
        <div style={{ position: "absolute", inset: "7px 0", borderRadius: 2, background: "#334155" }} />
        <div style={{ position: "absolute", top: 3, bottom: 3, left: `${50 - band}%`, width: `${band * 2}%`, borderRadius: 4, background: "rgba(34,197,94,.45)", border: "1px solid #22c55e" }} />
        {[0, 25, 50, 75, 100].map((t) => <div key={t} style={{ position: "absolute", left: `${t}%`, top: t === 50 ? 0 : 5, bottom: t === 50 ? 0 : 5, width: 1, background: "#64748b" }} />)}
        <div style={{
          position: "absolute", left: `${pos * 100}%`, top: -1, bottom: -1, width: 4, marginLeft: -2, borderRadius: 2,
          background: color, boxShadow: `0 0 8px ${color}`, transition: "left .15s ease-out, background .2s", opacity: status === "no-face" ? 0.4 : 1,
        }} />
      </div>
      <div aria-live="polite" style={{ color }}>{TUNER_TEXT[status]}</div>
    </div>
  );
}

/**
 * Highlights the cell you are looking at. Closing your eyes for `longBlinkMs` fills it and selects it
 * (and plays the cell's note). Non-interactive overlay (pointer-events: none).
 */
export function GazeQuadrants({
  gaze, labels, enabled = true,
}: { gaze: Pick<ReturnType<typeof useGaze>, "quadrant" | "blinkProgress" | "selected" | "calibrated"> & { grid?: GridSize }; labels?: string[]; enabled?: boolean }) {
  if (!enabled || !gaze.calibrated) return null;
  const n: GridSize = gaze.grid ?? 2;
  const cells = Array.from({ length: n * n }, (_, i) => i);
  const ex = axisEdges(n, "x"), ey = axisEdges(n, "y");
  const text = (q: number) => labels?.[q] ?? cellName(q, n).replace(/^./, (c) => c.toUpperCase()).replace("-", " ");
  return (
    <div aria-hidden style={{ position: "fixed", inset: 0, zIndex: 2147483000, pointerEvents: "none" }}>
      {cells.map((q) => {
        const active = gaze.quadrant === q;
        const sel = gaze.selected?.quadrant === q ? gaze.selected.at : 0;
        return (
          <div key={q} style={{
            position: "absolute", left: `${ex[q % n] * 100}%`, width: `${(ex[q % n + 1] - ex[q % n]) * 100}%`, top: `${ey[Math.floor(q / n)] * 100}%`, height: `${(ey[Math.floor(q / n) + 1] - ey[Math.floor(q / n)]) * 100}%`, boxSizing: "border-box",
            background: active ? "rgba(37,99,235,.16)" : "transparent",
            border: active ? "4px solid rgba(37,99,235,.9)" : "4px solid transparent",
            transition: "background .12s, border-color .12s", display: "flex", alignItems: "center", justifyContent: "center",
            font: `600 ${n === 3 ? 20 : 28}px system-ui, sans-serif`, color: active ? "#1e3a8a" : "transparent",
          }}>
            {text(q)}
            {active && gaze.blinkProgress > 0 && (
              <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: `${gaze.blinkProgress * 100}%`, background: "rgba(34,197,94,.35)" }} />
            )}
            {sel > 0 && <div key={sel} style={{ position: "absolute", inset: 0, background: "rgba(34,197,94,.55)", animation: "gazeSelect .8s ease-out forwards" }} />}
          </div>
        );
      })}
      <style>{"@keyframes gazeSelect{from{opacity:1}to{opacity:0}}"}</style>
    </div>
  );
}
