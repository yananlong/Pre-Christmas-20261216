import { useEffect, useRef } from "react";

/*
 * The app's gesture grammar (docs: packages/eyenav-ui/README.md)
 *
 *   LOOK          highlight only. The looked-at target lifts (data-look). Never acts on its own.
 *   CHOOSE        long blink (ui.select()) — or, where dwell is on, holding the gaze until the bar fills.
 *                 Mouse: click.
 *   COMMAND       double blink (ui.command()) on a target that carries a command (shown as a •• tab):
 *                 navigate, switch mode, hide/show. Every command is undone by another double blink.
 *                 Mouse: double-click.
 *
 * Dwell is ON for the full-screen app and OFF for the overlay on top of a website (you are reading the
 * page behind it, so looking must never act).
 */

let selectSound = null;
/** Optional sound when something is chosen: setSelectSound((cell) => playCellTone(cell)). */
export const setSelectSound = (fn) => { selectSound = fn; };
const firstCell = (el) => { const c = Number(String(el?.dataset.cell ?? "").split(" ")[0]); return Number.isFinite(c) ? c : null; };
const sound = (el) => { const c = firstCell(el); if (c != null) selectSound?.(c); };

const DBL_CLICK_MS = 260; // mouse: on a target with a command, a click waits this long in case it is a double-click

/**
 * A selectable region in one or more cells of the current <Grid>. `cell` is a space-separated list of
 * cell indexes in reading order ("0" top-left; "6 7 8" the bottom row of a 3 × 3).
 *   onSelect   what CHOOSE does
 *   command    optional { label, icon?, run } — what COMMAND (double blink) does; drawn as a •• tab
 *   dwell      ms to fill when dwell is on (default 1200)
 */
export function Target({ cell, dwell = 1200, onSelect, command, className = "", style, children, ...rest }) {
  const ref = useRef(null);
  const cfg = useRef({ dwell, onSelect, command });
  cfg.current = { dwell, onSelect, command };
  const pending = useRef(0);
  useEffect(() => { if (ref.current) ref.current.__eyenav = cfg; });
  useEffect(() => () => clearTimeout(pending.current), []);
  const click = () => {
    if (!cfg.current.command) { sound(ref.current); cfg.current.onSelect?.(); return; }
    clearTimeout(pending.current);
    pending.current = setTimeout(() => { sound(ref.current); cfg.current.onSelect?.(); }, DBL_CLICK_MS);
  };
  const dbl = () => { if (!cfg.current.command) return; clearTimeout(pending.current); cfg.current.command.run?.(); };
  return (
    <div ref={ref} data-target="" data-cell={cell} className={`target ${command ? "has-cmd" : ""} ${className}`} style={style}
      onClick={click} onDoubleClick={dbl} {...rest}>
      {children}
      {command && <CommandTab command={command} />}
      <span className="fill" aria-hidden="true" />
    </div>
  );
}

/** The •• tab: this target also has a double-blink command. */
export function CommandTab({ command }) {
  return (
    <span className="cmd" aria-label={`Double blink: ${command.label}`}>
      <span className="cmd-dots" aria-hidden="true"><i /><i /></span>
      {command.icon}
      <span>{command.label}</span>
    </span>
  );
}

const GRACE_MS = 250;      // brief exits (jitter) don't reset progress
const REFRACTORY_MS = 600; // pause after any selection or command
const REARM_PX = 150;      // after a dwell selection, the pointer must move this far before a new dwell can start
const BLINK_MEMORY_MS = 1500; // blinks act on the target you were looking at up to this long ago
const HYSTERESIS = 0.08;   // stay in the current cell until the point is 8% of a cell past its edge

const byCell = (root, c) => (c == null ? null : root.querySelector(`[data-target][data-cell~="${c}"]`));

/** Cell under a viewport point, relative to the grid's box. Points outside the grid clamp to the nearest cell. */
function cellAt(pt, el, prev) {
  const n = Number(el.dataset.grid);
  const r = el.getBoundingClientRect();
  const fx = ((pt.x - r.left) / r.width) * n, fy = ((pt.y - r.top) / r.height) * n;
  if (prev != null) {
    const pc = prev % n, pr = Math.floor(prev / n);
    if (fx > pc - HYSTERESIS && fx < pc + 1 + HYSTERESIS && fy > pr - HYSTERESIS && fy < pr + 1 + HYSTERESIS) return prev;
  }
  const c = Math.min(n - 1, Math.max(0, Math.floor(fx)));
  const rr = Math.min(n - 1, Math.max(0, Math.floor(fy)));
  return rr * n + c;
}

/**
 * Runs the gesture loop for the targets inside `rootRef` (or the whole document).
 * `input.current` provides:
 *   mode            "eyes" | "mouse"
 *   getPoint()      {x, y} viewport px, or null when there's no reliable point (blink, lost face)
 *   getQuadrant()   optional, eyes mode: the tracker's own quadrant (0..3). Used on 2 × 2 grids.
 *   getBlink()      optional: long-blink progress 0..1 (drawn on the target you were looking at)
 * opts.dwell        false → looking never acts; only blinks (and clicks) choose.
 * Returns { lightRef, selectCurrent, commandCurrent }.
 */
export function useDwellEngine(input, { dwell = true, rootRef } = {}) {
  const lightRef = useRef(null);
  const api = useRef({ selectCurrent: () => {}, commandCurrent: () => {} });
  const dwellOn = useRef(dwell); dwellOn.current = dwell;

  useEffect(() => {
    let raf, cur = null, start = 0, lastIn = 0, prev = performance.now();
    let blockUntil = 0, rearmFrom = null, blinkEl = null, cell = null, seen = null, seenAt = 0, lookEl = null;
    const root = () => rootRef?.current ?? document;

    const setP = (el, p) => {
      el.style.setProperty("--p", p.toFixed(3));
      if (p > 0) el.setAttribute("data-on", ""); else el.removeAttribute("data-on");
    };
    const setLook = (el) => {
      if (lookEl === el) return;
      lookEl?.removeAttribute("data-look");
      el?.setAttribute("data-look", "");
      lookEl = el;
    };
    const clear = () => { if (cur) setP(cur, 0); cur = null; };
    const flash = (el) => { el.classList.add("chosen"); setTimeout(() => el.classList.remove("chosen"), 450); };
    const done = (now, pt) => {
      clear();
      if (blinkEl) { setP(blinkEl, 0); blinkEl = null; }
      blockUntil = now + REFRACTORY_MS;
      rearmFrom = pt ? { x: pt.x, y: pt.y } : null;
      seen = null;
    };
    const fire = (el, now, pt) => { done(now, pt); sound(el); flash(el); el.__eyenav?.current?.onSelect?.(); };
    const recent = (now) => (seen && seen.isConnected && now - seenAt < BLINK_MEMORY_MS ? seen : null);

    // Blinks are deliberate, so they skip the re-arm rule (but not the refractory pause).
    api.current.selectCurrent = () => {
      const now = performance.now();
      if (now < blockUntil) return;
      const el = recent(now);
      if (el) fire(el, now, input.current.getPoint());
    };
    api.current.commandCurrent = () => {
      const now = performance.now();
      if (now < blockUntil) return;
      const el = recent(now), cmd = el?.__eyenav?.current?.command;
      if (!cmd) return;
      done(now, input.current.getPoint());
      el.classList.add("commanded"); setTimeout(() => el.classList.remove("commanded"), 450);
      cmd.run?.();
    };

    const tick = (now) => {
      const dt = now - prev; prev = now;
      const src = input.current;
      const pt = src.getPoint();

      const light = lightRef.current;
      if (light) {
        light.style.opacity = pt ? "1" : "0";
        if (pt) light.style.transform = `translate3d(${pt.x}px, ${pt.y}px, 0)`;
      }

      let hit = null;
      if (pt) {
        if (src.mode === "eyes") {
          const g = root().querySelector("[data-grid]");
          if (g) {
            const q = Number(g.dataset.grid) === 2 ? src.getQuadrant?.() : null;
            cell = q != null ? q : cellAt(pt, g, cell);
            hit = byCell(root(), cell);
          }
        } else {
          // The document or ShadowRoot that holds the board: hit-testing pierces into the extension's shadow DOM.
          const r = root().getRootNode?.() ?? document;
          const at = (r.elementFromPoint ? r : document).elementFromPoint(pt.x, pt.y);
          hit = at?.closest?.("[data-target]") ?? null;
        }
      }
      if (hit) { seen = hit; seenAt = now; }
      setLook(hit);

      if (rearmFrom && pt && Math.hypot(pt.x - rearmFrom.x, pt.y - rearmFrom.y) > REARM_PX) rearmFrom = null;
      const armed = dwellOn.current && now >= blockUntil && !rearmFrom;

      if (!armed) {
        clear();
      } else if (hit && hit === cur) {
        lastIn = now;
        const c = hit.__eyenav?.current;
        const p = Math.min(1, (now - start) / (c?.dwell ?? 1200));
        setP(hit, p);
        if (p >= 1) fire(hit, now, pt);
      } else if (cur && now - lastIn < GRACE_MS) {
        start += dt; // freeze progress during the grace window
      } else {
        clear();
        if (hit) { cur = hit; start = now; lastIn = now; }
      }

      // Long-blink progress shows on the same bar, on the target you were looking at.
      const b = src.getBlink?.() ?? 0;
      const bEl = b > 0 && now >= blockUntil ? recent(now) : null;
      if (blinkEl && blinkEl !== bEl && blinkEl !== cur) setP(blinkEl, 0);
      if (bEl) {
        const own = bEl === cur ? Number(bEl.style.getPropertyValue("--p")) || 0 : 0;
        setP(bEl, Math.max(own, b));
      }
      blinkEl = bEl;

      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); setLook(null); };
  }, [input, rootRef]);

  return {
    lightRef,
    selectCurrent: () => api.current.selectCurrent(),
    commandCurrent: () => api.current.commandCurrent(),
  };
}
