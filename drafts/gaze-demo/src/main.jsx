import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useGaze, GazeCalibration, GazeQuadrants, DistanceTuner, cellName } from "react-gaze-tracker";

function App() {
  const [log, setLog] = useState([]);
  const gridRef = useRef(2);
  const gaze = useGaze({ onSelect: (q) => setLog((l) => [cellName(q, gridRef.current), ...l].slice(0, 5)) });
  gridRef.current = gaze.grid;
  const [cal, setCal] = useState(false);
  const [result, setResult] = useState(null);
  const begin = async () => { await gaze.start(); setCal(true); };
  return (
    <div style={{ padding: 24, paddingTop: 90, position: "relative", zIndex: 1 }}>
      <h1>react-gaze-tracker demo</h1>
      <p>Status: <b>{gaze.status}</b> {gaze.progress && `(${gaze.progress})`} {gaze.calibrated && "· calibrated"}</p>
      {gaze.error && <p style={{ color: "crimson" }}>{String(gaze.error.message || gaze.error)}</p>}
      <p>
        <button onClick={begin} disabled={gaze.status === "loading"}>Start &amp; calibrate</button>{" "}
        <button onClick={() => setCal(true)} disabled={gaze.status === "idle" || gaze.status === "loading" || gaze.status === "error"}>Recalibrate</button>{" "}
        <button onClick={gaze.stop}>Stop</button>{" "}
        <button onClick={() => gaze.setGrid(gaze.grid === 2 ? 3 : 2)}>Grid: {gaze.grid}×{gaze.grid} (switch to {gaze.grid === 2 ? "3×3" : "2×2"})</button>
      </p>
      {result && <p>Last calibration: right quadrant {result.hits}/{result.total} ({result.quality})</p>}
      <p>Look at a cell, then <b>close your eyes for about a second</b> to select it.</p>
      {gaze.calibrated && <p>Looking at: <b>{gaze.quadrant === null ? "–" : cellName(gaze.quadrant, gaze.grid)}</b></p>}
      {log.length > 0 && <><b>Selected:</b><ol>{log.map((l, i) => <li key={i}>{l}</li>)}</ol></>}
      <GazeQuadrants gaze={gaze} />
      <GazeCalibration gaze={gaze} active={cal} onDone={(r) => { setCal(false); if (r) setResult(r); }} />
      {gaze.status !== "idle" && gaze.status !== "error" && <DistanceTuner gaze={gaze} />}
    </div>
  );
}
createRoot(document.getElementById("root")).render(<App />);
