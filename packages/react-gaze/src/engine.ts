// Calibration-aware wrapper around the vendored WebEyeTrack. It adds "collect many frames per
// target, reject outliers, fit once" calibration, which WebEyeTrack's one-click adapt() flow lacks.
import WebEyeTrack from "./vendor/webeyetrack/WebEyeTrack";

export interface StepOut {
  /** Normalised point of gaze, centre origin, [-0.5, 0.5]. */
  pog: [number, number];
  /** A face was found in the frame. */
  face: boolean;
  /** Eyes open (not blinking). */
  open: boolean;
  /** Normalised head direction in camera coordinates, when a face is present. */
  head: [number, number, number] | null;
  /** Estimated camera distance in cm (0 when no face). */
  distance: number;
  /** Samples gathered for the current capture window. */
  collected: number;
  timestamp: number;
}

const MAX_PER_TARGET = 8;

interface Sample { eye: ImageData; head: number[]; origin: number[]; pred: number[]; x: number; y: number; }

/** Where the user should be looking right now (viewport fractions), or null to skip this frame. */
export type TargetFn = (nowMs: number) => { x: number; y: number } | null;

/**
 * Cap on frames sent to the fit. Cost is linear in this (every frame goes through the CNN on the
 * main thread), and a 2x3 affine map is well determined by ~100 frames spread over the whole screen.
 * Subsampled with an even stride so every line and point of the journey stays represented.
 */
const MAX_FIT_SAMPLES = 96;

export class GazeEngine {
  private t = new WebEyeTrack(60, 60);
  private capture: { x: number; y: number; samples: Sample[] } | null = null;
  private stream: { fn: TargetFn; samples: Sample[] } | null = null;
  private targets: Sample[][] = [];

  async init(baseUrl: string) {
    await this.t.initialize(baseUrl);
  }

  async step(frame: ImageData, timestamp: number): Promise<StepOut> {
    const r = await this.t.step(frame, timestamp);
    const face = r.facialLandmarks.length > 0;
    const open = face && r.gazeState === "open";
    if (open && this.capture) {
      this.capture.samples.push({
        eye: r.eyePatch, head: r.headVector, origin: r.faceOrigin3D, pred: [r.normPog[0], r.normPog[1]], x: this.capture.x, y: this.capture.y,
      });
    }
    if (open && this.stream) {
      const t = this.stream.fn(performance.now());
      if (t) this.stream.samples.push({
        eye: r.eyePatch, head: r.headVector, origin: r.faceOrigin3D, pred: [r.normPog[0], r.normPog[1]], x: t.x, y: t.y,
      });
    }
    return {
      pog: [r.normPog[0], r.normPog[1]], face, open,
      head: face && r.headVector.length === 3 && r.headVector.every(Number.isFinite)
        ? [r.headVector[0], r.headVector[1], r.headVector[2]] : null,
      distance: face ? r.faceOrigin3D[2] : 0,
      collected: this.capture?.samples.length ?? this.stream?.samples.length ?? 0, timestamp,
    };
  }

  /** Forget any previous personalisation and start a fresh calibration. */
  reset() {
    const t = this.t as any;
    t.affineMatrix?.dispose?.();
    t.affineMatrix = null;
    t.calibData = { supportX: [], supportY: [], timestamps: [], ptType: [] };
    this.targets = [];
    this.capture = null;
    this.stream = null;
  }

  /** x, y: viewport fractions in [0,1]. */
  beginCapture(x: number, y: number) { this.capture = { x, y, samples: [] }; }

  /** Close the window; keeps the most self-consistent frames (min 3, max 8). */
  endCapture(): number {
    const c = this.capture;
    this.capture = null;
    if (!c || c.samples.length < 3) return 0;
    const med = (a: number[]) => [...a].sort((p, q) => p - q)[Math.floor(a.length / 2)];
    const mx = med(c.samples.map((s) => s.pred[0]));
    const my = med(c.samples.map((s) => s.pred[1]));
    const ranked = c.samples
      .map((s) => ({ s, d: Math.hypot(s.pred[0] - mx, s.pred[1] - my) }))
      .sort((a, b) => a.d - b.d);
    // Most self-consistent 70%, capped: the fit cost scales with sample count and a handful of
    // clean frames per corner is plenty for a 2x3 affine map.
    const n = Math.min(MAX_PER_TARGET, Math.max(3, Math.ceil(ranked.length * 0.7)));
    const keep = ranked.slice(0, n).map((r) => r.s);
    this.targets.push(keep);
    return keep.length;
  }

  /**
   * Start collecting frames while the target moves: every frame is labelled with `fn(now)`
   * (the hook passes the dot position a little in the past, since eyes trail the dot).
   */
  beginStream(fn: TargetFn) { this.stream = { fn, samples: [] }; }

  /** Stop a moving capture and keep its frames. Returns how many were kept. */
  endStream(): number {
    const s = this.stream;
    this.stream = null;
    if (!s || s.samples.length < 3) return 0;
    this.targets.push(s.samples);
    return s.samples.length;
  }

  /** Fit the personalisation on everything collected since reset(). */
  async fit(): Promise<{ targets: number; samples: number }> {
    let all = this.targets.flat();
    if (all.length > MAX_FIT_SAMPLES) {
      const step = all.length / MAX_FIT_SAMPLES;
      all = Array.from({ length: MAX_FIT_SAMPLES }, (_, i) => all[Math.floor(i * step)]);
    }
    if (all.length < 4) throw new Error("Not enough calibration samples — keep your face in view and retry.");
    await this.t.adapt(
      all.map((a) => a.eye),
      all.map((a) => a.head),
      all.map((a) => a.origin),
      all.map((a) => [a.x - 0.5, a.y - 0.5]),
      // 0 gradient steps: WebEyeTrack's inner step is lr 1e-5 (a near no-op) but costs a full CNN
      // forward/backward over every sample. The affine map it fits first does the personalisation.
      0,
    );
    return { targets: this.targets.length, samples: all.length };
  }

  /** Optional drift correction: treat the latest frame as looking at (x, y). */
  async refine(x: number, y: number) {
    const r = this.t.latestGazeResult;
    if (!r || r.gazeState !== "open" || !r.facialLandmarks.length) return;
    await this.t.adapt([r.eyePatch], [r.headVector], [r.faceOrigin3D], [[x - 0.5, y - 0.5]], 1, 1e-5, "click");
  }
}
