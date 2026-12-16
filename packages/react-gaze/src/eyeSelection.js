/** A blink is a closure in either eye. */
export function isEyeBlinkClosed(leftEAR, rightEAR, threshold = 0.2) {
  return Number.isFinite(leftEAR) && Number.isFinite(rightEAR) &&
    Number.isFinite(threshold) && threshold > 0 &&
    (leftEAR < threshold || rightEAR < threshold);
}

/** Use the last known cell from before eyelids started to droop. */
export function selectPreBlinkCell(history, now, fallback, lagMs = 250) {
  const cutoff = now - lagMs;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].t <= cutoff) return history[i].q;
  }
  return fallback;
}
