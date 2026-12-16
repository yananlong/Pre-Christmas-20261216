const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

/** Optional bounded head-direction contribution to the focus point; never selects. */
export function headFocus(x, y, head, state) {
  if (!state.enabled || !Array.isArray(head) || head.length < 2 || !head.slice(0, 2).every(Number.isFinite)) {
    state.anchor = null;
    return { x, y };
  }
  if (!state.anchor) state.anchor = head.slice(0, 2);
  const offset = (value, neutral) => {
    const delta = value - neutral;
    const deadzone = 0.04;
    return Math.abs(delta) <= deadzone ? 0 : clamp((delta - Math.sign(delta) * deadzone) * 1.2, -0.2, 0.2);
  };
  return { x: clamp(x + offset(head[0], state.anchor[0]), 0, 1),
    y: clamp(y + offset(head[1], state.anchor[1]), 0, 1) };
}
