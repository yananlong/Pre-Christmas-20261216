import { useMemo } from "react";
import { useOverlay } from "../store.js";
import { confirmTiles } from "../layouts.js";
import { GazeGrid } from "./GazeGrid.jsx";
import { Calibration } from "./Calibration.jsx";
import { AgentCursor, AgentStatus } from "./Agent.jsx";
import { BlinkCounter, DistanceTuner, GazePoint, VoicePrompt } from "./Feedback.jsx";
import { EyesClosedLight } from "./EyesClosedLight.jsx";

// Everything drawn on the page, back to front. All of it ignores the mouse, so the page
// (and the agent's clicks) keep working underneath.
export function Overlay() {
  return (
    <>
      <Calibration />
      <Veil />
      <ConnectedGrid />
      <GazePoint />
      <AgentCursor />
      <DistanceTuner />
      <BlinkCounter />
      <VoicePrompt />
      <AgentStatus />
      <EyesClosedLight />
    </>
  );
}

// When the grid opens, the page behind is blurred and washed out so the tiles stand alone.
export function Veil() {
  const on = useOverlay((s) => s.grid.visible);
  return <div className="layer veil" data-on={on || undefined} />;
}

// The gaze grid, fed from the store.
// A yes / no question is always two big halves, left and right, whatever grid the panel uses.
// The panel still sends the cell in its own grid, so the left half of the columns means Yes.
function ConnectedGrid() {
  const g = useOverlay((s) => s.grid);
  const cell = useOverlay((s) => s.gaze.cell);
  const progress = useOverlay((s) => s.gaze.progress);
  const closed = useOverlay((s) => s.gaze.closed);
  const selection = useOverlay((s) => s.selection);
  const yn = g.mode === "confirm";
  const looking = yn && cell >= 0 ? ((cell % g.cols) * 2 < g.cols ? 0 : 1) : cell;
  const tiles = useMemo(() => {
    if (yn) return confirmTiles(2, 1, g.confirmText);
    return Array.from({ length: g.cols * g.rows }, (_, i) => {
      const t = g.tiles[i] || {};
      const detail = g.mode === "choose" && t.emoji ? `${t.emoji} · ${t.detail || ""}` : t.detail || "";
      return { title: t.title || (g.mode === "test" ? `Cell ${i + 1}` : ""), detail, variant: t.variant };
    });
  }, [g, yn]);
  return (
    <GazeGrid
      cols={yn ? 2 : g.cols} rows={yn ? 1 : g.rows} tiles={tiles} visible={g.visible} accent={g.accent} skin={g.skin}
      looking={g.visible ? looking : -1} progress={progress} closed={closed} selection={selection}
    />
  );
}
