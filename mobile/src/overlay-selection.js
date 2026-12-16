/** Consent occupies the middle of the screen, left for use and right for pause. */
export function overlayFocusAt(x, y, prompt) {
  if (prompt) return x < 0.5 ? 'approve' : 'decline';
  const controls = ['back', 'head', 'pause', 'close'];
  return controls[(y < 0.5 ? 0 : 2) + (x < 0.5 ? 0 : 1)];
}

/**
 * Browsing over an approved app is a cross: Scroll up at the top centre, Back on the left, Controls on the
 * right and Scroll down at the bottom centre. The order below is the control set, not a screen order.
 */
export const BROWSE_CONTROLS = Object.freeze(['up', 'back', 'down', 'controls']);

/**
 * Cross mapping for browsing. The top/bottom centre scroll zones only scroll by dwell and never select; Back
 * and Controls are the left and right thirds of the middle band; corners and the centre select nothing.
 */
export function browseFocusAt(x, y) {
  if (scrollZoneAt(x, y)) return null;
  if (y < 0.25 || y > 0.75) return null;
  if (x < 0.3) return 'back';
  if (x > 0.7) return 'controls';
  return null;
}

export function scrollZoneAt(x, y) {
  if (x < 0.25 || x > 0.75) return null;
  return y < 0.12 ? 'up' : y > 0.88 ? 'down' : null;
}

/** One scroll per 500 ms dwell, then neutral gaze and an 800 ms cooldown. */
export class GazeScroll {
  constructor() { this.lastAction = -Infinity; this.reset(); }
  reset() { this.needsNeutral = true; this.candidate = null; this.since = 0; this.last = 0; }
  step(now, x, y, enabled) {
    if (!enabled || !Number.isFinite(now) || !Number.isFinite(x) || !Number.isFinite(y)) { this.reset(); return null; }
    const zone = scrollZoneAt(x, y);
    if (!zone) {
      this.candidate = null;
      if (x >= 0.25 && x <= 0.75 && y >= 0.35 && y <= 0.65) this.needsNeutral = false;
      return null;
    }
    if (this.needsNeutral) return null;
    if (this.candidate !== zone || now < this.last || now - this.last > 400) {
      this.candidate = zone; this.since = now;
    }
    this.last = now;
    if (now - this.since < 500 || now - this.lastAction < 800) return null;
    this.lastAction = now;
    this.needsNeutral = true;
    this.candidate = null;
    return zone;
  }
}

export function preBlinkAction(history, startedAt) {
  const prior = history.filter((sample) => sample.t <= startedAt - 250);
  const sample = prior.length ? prior[prior.length - 1] : history.at(-1);
  return sample?.id && sample.t <= startedAt && startedAt - sample.t <= 1000 ? sample.id : null;
}

export function confirmAction(previous, id, now) {
  if (!id) return { confirmed: false, armed: previous };
  if (previous?.id === id && now >= previous.at && now - previous.at < 8000) return { confirmed: true, armed: null };
  return { confirmed: false, armed: { id, at: now } };
}
