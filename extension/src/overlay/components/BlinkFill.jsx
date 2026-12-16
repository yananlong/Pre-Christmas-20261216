// The fill that rises through a tile while a dwell or long blink runs.
// It sits on top of the tile with its own copy of the label, so the text is never covered.
// Three blobs grow at different rates so the edge moves like liquid. The timer is the --p
// custom property set on the parent tile; all the motion is CSS, so it stays on the GPU.
export function BlinkFill({ children }) {
  return <div className="blink-fill" aria-hidden="true">{children}</div>;
}
