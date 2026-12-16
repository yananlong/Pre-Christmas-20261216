import { memo } from "react";
import { BlinkFill } from "./BlinkFill.jsx";

// One choice on the gaze grid, set like a small poster: a small caption over a very large title.
//
// state     "idle" | "looking" | "filling" | "armed" | "picked"
// progress  0 to 1, how far the dwell or long blink has run (drives the fill)
// variant   "action" | "yes" | "no" | "blank"
// tag       optional word shown after a blink in place of the default ("Starting")
// h, v      where the words sit: "start" | "center" | "end" across and down. GazeGrid pushes them
//           to the outer edge of the screen, so each title is far from its neighbours' titles
//           and a glance at the words lands clearly on one tile.
//
// Looking turns the whole tile the accent colour. Filling rises a soft gradient from the bottom.
// The text stays black in every state, so contrast never drops.
const TAGS = { armed: "Blink again to start", picked: "Starting" };

export const Tile = memo(function Tile({ title, detail, state = "idle", progress = 0, variant = "action", h = "start", v = "end", tag: custom }) {
  const filled = state === "filling" || state === "armed" || state === "picked";
  const tag = state === "armed" || state === "picked" ? custom || TAGS[state] : undefined;
  return (
    <div className="tile" data-state={state} data-variant={variant} data-h={h} data-v={v} style={{ "--p": progress }}>
      <TileLabel title={title} detail={detail} tag={tag} />
      {filled && <BlinkFill><TileLabel title={title} detail={detail} tag={tag} /></BlinkFill>}
    </div>
  );
});

// The caption sits just above the title. After a full blink the tag takes the caption's place.
export function TileLabel({ title, detail, tag }) {
  return (
    <>
      {tag ? <span className="tile-tag">{tag}</span> : detail ? <p className="tile-detail">{detail}</p> : null}
      <h2 className="tile-title">{title}</h2>
    </>
  );
}
