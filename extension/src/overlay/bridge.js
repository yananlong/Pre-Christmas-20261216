// Messages from the side panel → overlay state. The message format is unchanged from the old content.js,
// so the panel code does not need to know the overlay is now built from components.
import { initialState } from "./store.js";
import { describePage } from "./page-summary.js";

export function connectPanel({ store, host }) {
  const { set, get } = store;
  const timers = {};
  const later = (key, ms, fn) => { clearTimeout(timers[key]); timers[key] = setTimeout(fn, ms); };

  const actions = {
    "cal:begin": () => set({ calibration: { ...get().calibration, active: true } }),
    "cal:show": ({ target, phase = "", info = null }) =>
      set({ calibration: { ...get().calibration, active: get().calibration.active || !!target, target: target || null, phase, info } }),
    "cal:caption": ({ text }) => set({ calibration: { ...get().calibration, caption: text || "" } }),
    "cal:end": () => set({ calibration: initialState.calibration }),

    // Partial updates are allowed: { visible: false } just hides the grid.
    // A new { grid: n } without cols/rows means a square grid again.
    grid: (m) => {
      const g = { ...get().grid };
      if ("grid" in m && !("cols" in m)) { g.cols = m.grid; g.rows = m.grid; }
      if ("cols" in m) g.cols = m.cols;
      if ("rows" in m) g.rows = m.rows;
      if ("labels" in m) g.tiles = m.labels || [];
      for (const k of ["visible", "mode", "confirmText", "accent", "skin"]) if (k in m) g[k] = m[k];
      g.visible = !!g.visible;
      // A new grid is a new choice, so the eyes-closed light is ready to run again.
      set({ grid: g, gaze: { ...get().gaze, cell: -1, progress: 0 }, selection: initialState.selection, lightSpent: false });
    },
    // blink is the hold timer (0 to 1). closed says whether the eyes are shut while it runs; the panel's
    // long blink always is, so it defaults to true when the timer runs. A dwell sends closed: false.
    gaze: ({ x, y, cell, blink, closed }) =>
      // No gaze (face lost): hide the point but leave the tiles as they were, like before.
      set({ gaze: x == null ? { ...get().gaze, x: null, y: null }
        : { x, y, cell: cell ?? -1, progress: blink || 0, closed: closed ?? (blink || 0) > 0 },
        ...(x != null && !(blink > 0) ? { lightSpent: false } : null) }),
    // tag replaces the tile's default caption ("Starting"), e.g. "Selected" in test mode.
    select: ({ cell, armed, tag }) => {
      const { gaze, flash } = get();
      // flashed: picked with the eyes shut, so the white flash plays first and the tile's settle waits for it to lift.
      set({ selection: { cell, state: armed ? "armed" : "picked", tag, flashed: gaze.closed }, ...(gaze.closed ? { flash: flash + 1, lightSpent: true } : null) });
      if (armed) clearTimeout(timers.picked);
      else later("picked", gaze.closed ? 1100 : 650, () => set({ selection: initialState.selection }));
    },

    tuner: ({ visible, status, ratio }) => set({ tuner: { visible: !!visible, status: status || "", ratio: ratio || 0 } }),
    blinks: ({ n }) => {
      set({ blinks: n || 0 });
      if (n > 0) later("blinks", 1200, () => set({ blinks: 0 }));
    },
    voice: ({ state, text, level }) => set({ voice: { state: state || null, text: text || "", level: level || 0 }, ...(state ? { blinks: 0 } : null) }),

    "agent:cursor": ({ x, y, label, kind }) => {
      clearTimeout(timers.cursor);
      set({ agent: { ...get().agent, cursor: { x, y, label: label || "", kind, seq: Date.now() } } });
    },
    "agent:status": ({ text, state }) => {
      if (!state) { set({ agent: initialState.agent }); return; }
      set({ agent: { ...get().agent, status: { text: text || "", state } } });
      if (state !== "running") later("cursor", 1500, () => set({ agent: { ...get().agent, cursor: null } }));
    },
  };

  chrome.runtime.onMessage.addListener((m, _s, reply) => {
    if (!m || !m.glance) return;
    if (m.type === "ping") { reply({ ok: true, w: innerWidth, h: innerHeight }); return; }
    if (m.type === "describe") { reply(describePage(host)); return; }
    if (m.type === "hide") {
      // Hidden for a screenshot: reply once the browser has painted without the overlay.
      host.style.visibility = m.hidden ? "hidden" : "visible";
      requestAnimationFrame(() => requestAnimationFrame(() => reply({ ok: true })));
      return true;
    }
    actions[m.type]?.(m);
  });

  // The side panel holds a port open; when it closes, clear everything off the page.
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "glance-panel") return;
    port.onDisconnect.addListener(() => {
      Object.values(timers).forEach(clearTimeout);
      set({ ...initialState, grid: { ...get().grid, visible: false } });
    });
  });
  chrome.runtime.sendMessage({ glance: true, type: "hello" }).catch(() => {});
}
