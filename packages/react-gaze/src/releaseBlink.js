/** Deliberate eye closure that fires only after a continuous hold and release. */
export class ReleaseBlinkDetector {
  constructor(maxGapMs = 400) {
    this.maxGapMs = maxGapMs;
    this.reset();
  }

  reset() {
    this.blink = null;
    // A new tracker or a lost face must see an open eye state before arming.
    this.needsOpen = true;
  }

  step(now, face, open, cell, thresholdMs) {
    if (!Number.isFinite(now) || !face) {
      this.reset();
      return { type: 'cancel' };
    }
    if (open) {
      this.needsOpen = false;
      const blink = this.blink;
      this.blink = null;
      if (!blink) return { type: 'idle' };
      const duration = now - blink.since;
      if (now - blink.last > this.maxGapMs || duration < 0) return { type: 'cancel' };
      if (blink.cell !== null && duration >= blink.thresholdMs) {
        return { type: 'select', cell: blink.cell, since: blink.since, duration };
      }
      return { type: 'short', cell: blink.cell, since: blink.since, duration };
    }
    if (this.needsOpen) return { type: 'idle' };
    if (this.blink && (now < this.blink.last || now - this.blink.last > this.maxGapMs)) {
      this.reset();
      return { type: 'cancel' };
    }
    if (!this.blink) {
      const threshold = Number.isFinite(thresholdMs) && thresholdMs > 0 ? thresholdMs : 700;
      this.blink = { cell, since: now, last: now, thresholdMs: threshold };
    }
    const blink = this.blink;
    blink.last = now;
    const duration = now - blink.since;
    return { type: 'hold', cell: blink.cell, since: blink.since, duration,
      progress: Math.min(1, duration / blink.thresholdMs), thresholdMs: blink.thresholdMs };
  }
}
