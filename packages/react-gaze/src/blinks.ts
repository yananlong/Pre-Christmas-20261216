/**
 * Triple-blink detector: three quick, deliberate blinks in a row.
 *
 * Built to be hard to trigger by accident and hard to miss on purpose:
 *  - Frames are debounced: a closure only ends after the eyes stay open for `minGapMs`, so one-frame
 *    "open" glitches inside a blink do not split it in two.
 *  - Each blink must last `minBlinkMs`..`maxBlinkMs`. Too short is landmark noise; too long is a
 *    long blink (the select gesture) and wipes the sequence.
 *  - The three blinks must follow each other within `maxGapMs` and finish inside `windowMs`.
 *  - Losing the face, or a stall in the camera feed, resets everything.
 *  - After firing there is a `cooldownMs` quiet period, so a fourth blink cannot re-fire.
 */
export interface TripleBlinkOptions {
  /** Eyes must stay open this long (ms) to end a blink. Default 70. */
  minGapMs?: number;
  /** Shortest closure that counts (ms, estimated incl. one frame). Default 50. */
  minBlinkMs?: number;
  /** Longest closure that counts (ms). Default 350, under the long-blink select time. */
  maxBlinkMs?: number;
  /** Longest pause between two blinks (ms). Default 650. */
  maxGapMs?: number;
  /** All three blinks must be done within this long (ms). Default 1800. */
  windowMs?: number;
  /** Quiet time after a trigger (ms). Default 1500. */
  cooldownMs?: number;
  /** Frames further apart than this (ms) mean the feed stalled. Default 400. */
  stallMs?: number;
}

export class TripleBlinkDetector {
  private o: Required<TripleBlinkOptions>;
  private closedSince: number | null = null;
  private lastClosed = 0;
  private lastT = 0;
  private dt = 33; // running frame interval
  private blinks: { start: number; end: number }[] = [];
  private quietUntil = 0;

  constructor(opts: TripleBlinkOptions = {}) {
    this.o = { minGapMs: 70, minBlinkMs: 50, maxBlinkMs: 350, maxGapMs: 650, windowMs: 1800, cooldownMs: 1500, stallMs: 400, ...opts };
  }

  /** Blinks counted so far in the current sequence (0..2). */
  get count() { return this.blinks.length; }

  reset() { this.closedSince = null; this.blinks = []; }

  /** Feed one camera frame. Returns true on the frame the third blink completes. */
  push(t: number, face: boolean, open: boolean): boolean {
    const o = this.o;
    if (this.lastT && t - this.lastT > o.stallMs) this.reset();
    if (this.lastT) this.dt = Math.min(120, Math.max(16, this.dt * 0.8 + (t - this.lastT) * 0.2));
    this.lastT = t;
    if (!face) { this.reset(); return false; }

    if (!open) {
      if (this.closedSince === null) this.closedSince = t;
      this.lastClosed = t;
      // Already too long to be a quick blink: this is a long blink, not part of a triple.
      if (t - this.closedSince + this.dt > o.maxBlinkMs + o.minGapMs) this.blinks = [];
      return false;
    }

    // Eyes open. Only end the blink once they have stayed open long enough.
    if (this.closedSince === null || t - this.lastClosed < o.minGapMs) return false;
    const start = this.closedSince, end = this.lastClosed + this.dt;
    this.closedSince = null;
    const dur = end - start;
    if (dur > o.maxBlinkMs) { this.blinks = []; return false; }
    if (dur < o.minBlinkMs) return false; // noise: ignore, keep the sequence going

    const prev = this.blinks[this.blinks.length - 1];
    if (prev && start - prev.end > o.maxGapMs) this.blinks = [];
    this.blinks.push({ start, end });
    this.blinks = this.blinks.filter((b) => end - b.start <= o.windowMs);
    if (this.blinks.length >= 3 && t >= this.quietUntil) {
      this.blinks = []; this.quietUntil = t + o.cooldownMs;
      return true;
    }
    if (t < this.quietUntil) this.blinks = [];
    return false;
  }
}
