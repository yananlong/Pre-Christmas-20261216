// Turns a stream of short blinks into "double blink at cell N".
//
// A double blink is two short blinks that end within WINDOW_MS of each other while looking at the
// same cell. People also blink twice in a row without meaning to, so the caller should only map a
// double blink to actions that are cheap to undo (every command here is reversed by another double blink).

export const MIN_BLINK_MS = 40;   // shorter than this is tracker noise, not a blink
export const WINDOW_MS = 700;     // the second blink must end within this long of the first
export const REFRACTORY_MS = 600; // after a double blink fires, ignore blinks for this long

/**
 * @param {(cell: number) => void} onDouble called with the cell (0..8, row-major) the user was looking at
 * @returns {{ blink(cell: number, ms: number, now?: number): boolean, reset(): void }}
 *   blink() takes the cell and closed-eyes duration of one short blink; it returns true when that
 *   blink completed a double blink.
 */
export function createDoubleBlink(onDouble) {
  let first = null;     // { cell, t } of an unpaired blink
  let blockedUntil = 0;
  return {
    blink(cell, ms, now = performance.now()) {
      if (ms < MIN_BLINK_MS || now < blockedUntil) return false;
      if (first && first.cell === cell && now - first.t <= WINDOW_MS) {
        first = null;
        blockedUntil = now + REFRACTORY_MS;
        onDouble(cell);
        return true;
      }
      first = { cell, t: now };
      return false;
    },
    reset() { first = null; blockedUntil = 0; },
  };
}
