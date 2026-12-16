/** Tile sets drawn as a cross: Scroll up top, Back left, Controls/Ask Wink Wink, Nudge Nudge right, Scroll down bottom. */
const CROSS_SETS = [['up', 'back', 'down', 'controls'], ['up', 'down', 'back', 'ask']];
const AREAS = Object.freeze({ up: 'n', back: 'w', controls: 'e', ask: 'e', down: 's' });

/** 'cross' for the browsing and default tile sets, otherwise the plain 2x2 'grid'. */
export function gridLayout(ids) {
  const key = [...ids].sort().join('|');
  return CROSS_SETS.some((set) => [...set].sort().join('|') === key) ? 'cross' : 'grid';
}

/** CSS grid-area name for a tile id in the cross layout. */
export function crossArea(id) {
  return AREAS[id];
}
