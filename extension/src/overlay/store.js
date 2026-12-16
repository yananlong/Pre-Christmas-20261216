// One small store for everything the page overlay shows.
// Messages from the side panel write to it (see bridge.js). Components read only the slice they need,
// so a gaze update 60 times a second re-renders the one tile that changed, not the whole overlay.
import { useSyncExternalStore } from "react";

export const initialState = {
  hidden: false,
  calibration: { active: false, target: null, phase: "", info: null, caption: "" },
  // cols × rows is the grid shape. tiles are { title, detail } in reading order.
  // mode is "actions", "confirm" or "test". accent overrides the "looking" colour.
  // skin is the card style: "glass" (the shipped liquid-glass look) or "cards" (flat white).
  grid: { visible: false, cols: 2, rows: 2, mode: "test", tiles: [], confirmText: "", accent: null, skin: "glass" },
  // closed: the eyes are shut (a long blink), so progress runs while the user cannot see the screen.
  gaze: { x: null, y: null, cell: -1, progress: 0, closed: false },
  flash: 0, // bumps once per selection made with the eyes closed; drives the click of light
  lightSpent: false, // after the flash, stay off until the eyes open (the timer drops to 0)
  selection: { cell: -1, state: null }, // state: "armed" | "picked"
  tuner: { visible: false, status: "", ratio: 0 },
  blinks: 0,
  voice: { state: null, text: "", level: 0 },
  agent: { cursor: null, status: null }, // cursor: { x, y, label, kind, seq }; status: { text, state }
};

export function createStore(state) {
  const listeners = new Set();
  return {
    get: () => state,
    // set({ gaze: {...} }) replaces whole slices; pass a function to read the current state first.
    set(patch) {
      const next = typeof patch === "function" ? patch(state) : patch;
      state = { ...state, ...next };
      listeners.forEach((l) => l());
    },
    subscribe(l) { listeners.add(l); return () => listeners.delete(l); },
  };
}

export const store = createStore(initialState);

// useOverlay((s) => s.grid) re-renders only when that slice changes.
export function useOverlay(select, s = store) {
  return useSyncExternalStore(s.subscribe, () => select(s.get()));
}
