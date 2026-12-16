// Grid shapes. A shape is just columns × rows, so a new layout is one line here.
// The side panel sends { grid: n } for a square grid, or { cols, rows } for anything else.
export const SHAPES = {
  "3x3": { cols: 3, rows: 3 },
  "2x2": { cols: 2, rows: 2 },
  "2x1": { cols: 2, rows: 1 }, // left / right
  "1x2": { cols: 1, rows: 2 }, // top / bottom
  "1x1": { cols: 1, rows: 1 },
};

export function shapeFrom({ grid, cols, rows }) {
  return { cols: cols || grid || 2, rows: rows || grid || 2 };
}

// Density sets padding and tag size. Fewer, bigger tiles get more room.
export const densityOf = (cols, rows) => Math.max(cols, rows);

// Confirm mode: Yes in the first column (or top row when stacked), No in the last, blanks between.
export function confirmTiles(cols, rows, text) {
  const across = cols > 1, last = (across ? cols : rows) - 1;
  return Array.from({ length: cols * rows }, (_, i) => {
    const k = across ? i % cols : Math.floor(i / cols);
    if (k === 0) return { title: "Yes", detail: text || "Go ahead", variant: "yes" };
    if (k === last) return { title: "No", detail: "Stop here", variant: "no" };
    return { title: "", detail: "", variant: "blank" };
  });
}
