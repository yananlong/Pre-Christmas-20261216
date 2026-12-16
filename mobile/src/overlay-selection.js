/** Regions match the Android overlay's two columns and three rows. */
export function overlayFocusAt(x, y, prompt) {
  if (prompt) return y < 0.12 ? (x < 0.5 ? 'stop' : 'head') : (x < 0.5 ? 'approve' : 'decline');
  const controls = ['back', 'head', 'up', 'down', 'pause', 'stop'];
  return controls[Math.max(0, Math.min(2, Math.floor(y * 3))) * 2 + (x < 0.5 ? 0 : 1)];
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
