import { Tile } from "./Tile.jsx";
import { densityOf } from "../layouts.js";

// Lays tiles out in a cols × rows grid and works out each tile's state from where the eyes are.
// It has no idea where the data comes from, so it can be reused anywhere: the overlay, a preview,
// a settings screen. ConnectedGrid (in Overlay.jsx) feeds it from the store.
//
// tiles      [{ title, detail, variant? }] in reading order
// looking    index of the tile being looked at, or -1
// progress   0 to 1 for that tile
// closed     the eyes are shut while progress runs (a long blink). Then the tile doesn't fill:
//            nobody can see it, so only the screen dims (EyesClosedLight). An eyes-open dwell fills.
// selection  { cell, state: "armed" | "picked", tag? }
// skin       "glass" (liquid-glass cards) or "cards" (flat white cards); see overlay.css
export function GazeGrid({ cols, rows, tiles, visible, looking = -1, progress = 0, closed = false, selection, accent, skin = "glass" }) {
  const fill = closed ? 0 : progress;
  const count = cols * rows;
  return (
    <div
      id="grid"
      className="gaze-grid"
      data-visible={visible ? "" : undefined}
      data-density={densityOf(cols, rows)}
      data-skin={skin}
      data-committed={selection?.state ? "" : undefined}
      data-flashed={selection?.state && selection.flashed ? "" : undefined}
      style={{ gridTemplateColumns: `repeat(${cols},1fr)`, gridTemplateRows: `repeat(${rows},1fr)`, ...(accent ? { "--look": accent } : null) }}
    >
      {Array.from({ length: count }, (_, i) => {
        const t = tiles[i] || {};
        return (
          <Tile
            key={i}
            title={t.title}
            detail={t.detail}
            variant={t.variant}
            h={edge(i % cols, cols)}
            v={edge(Math.floor(i / cols), rows)}
            state={tileState(i, looking, fill, selection)}
            tag={selection?.cell === i ? selection.tag : undefined}
            progress={i === looking ? fill : 0}
          />
        );
      })}
    </div>
  );
}

// First column or row → "start", last → "end", anything between (or a single one) → "center".
// So on a 2×2 each title sits in its own screen corner, and on a 3×3 the middle row sits mid-height.
export const edge = (k, n) => (n === 1 ? "center" : k === 0 ? "start" : k === n - 1 ? "end" : "center");

export function tileState(i, looking, progress, selection) {
  if (selection?.cell === i && selection.state) return selection.state;
  if (i !== looking) return "idle";
  return progress > 0 ? "filling" : "looking";
}
