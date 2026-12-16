import { Target } from "./dwell.jsx";

/*
 * The app's visual system — layout primitives. Every screen is ONE <Grid>; everything on it sits in
 * whole cells. See docs/DESIGN-SYSTEM.md for the rules. In short:
 *   - Cell 0 (top-left) is always Back (or Stop), on every screen except Home and the feeling map.
 *   - The primary action (Do it / Send / Home) is always on the bottom row, ending bottom-right.
 *   - Colour means feeling and nothing else. Navigation is paper + ink.
 */

/** Grid placement for a list of cells, e.g. "1 3" → right column of a 2 × 2. */
export function areaOf(cell, n) {
  const cs = String(cell).trim().split(/\s+/).map(Number);
  const rows = cs.map((c) => Math.floor(c / n)), cols = cs.map((c) => c % n);
  return {
    gridRow: `${Math.min(...rows) + 1} / ${Math.max(...rows) + 2}`,
    gridColumn: `${Math.min(...cols) + 1} / ${Math.max(...cols) + 2}`,
    "--i": Math.min(...rows) + Math.min(...cols), // diagonal index: cells enter in a wave from top-left
  };
}

/** An n × n screen grid (n = 2 or 3). The engine reads data-grid to map gaze to cells. */
export function Grid({ n, children, label }) {
  return (
    <div className={`grid g${n}`} data-grid={n} style={{ "--n": n }} role="group" aria-label={label}>
      {children}
    </div>
  );
}

/** A selectable cell. Same props as Target, plus `n` for placement. */
export function Cell({ n, cell, style, ...rest }) {
  return <Target cell={cell} style={{ ...areaOf(cell, n), ...style }} {...rest} />;
}

/** A non-selectable area (message, progress). Gaze resting here never selects anything. */
export function Panel({ n, cell, className = "", children, style }) {
  return <div className={`panel ${className}`} style={{ ...areaOf(cell, n), ...style }}>{children}</div>;
}

export const Icon = {
  back: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>,
  stop: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>,
  check: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>,
  home: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7M6 9.5V20h12V9.5" /></svg>,
};

/** Cell 0. Back on every screen except Home and the feeling map; Stop while the agent works. */
export function Back({ n, onSelect, stop = false }) {
  return (
    <Cell n={n} cell="0" className="back" onSelect={onSelect}>
      <span className="lbl">{stop ? Icon.stop : Icon.back}{stop ? "Stop" : "Back"}</span>
    </Cell>
  );
}

/** A choice from a list: a short label and, optionally, one fact from the page under it. */
export function Option({ n, cell, label, detail, onSelect, command }) {
  return (
    <Cell n={n} cell={cell} className="opt" onSelect={onSelect} command={command}>
      <h2>{label}</h2>
      {detail && <p>{detail}</p>}
    </Cell>
  );
}

/** The primary action. Ink fill; always on the bottom row. */
export function Primary({ n, cell, icon = Icon.check, children, onSelect }) {
  return (
    <Cell n={n} cell={cell} className="go" onSelect={onSelect}>
      <span className="lbl">{icon}{children}</span>
    </Cell>
  );
}
