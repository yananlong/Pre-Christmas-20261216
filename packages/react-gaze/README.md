# react-gaze-tracker

Webcam eye tracking for React, built on [WebEyeTrack](https://github.com/RedForestAI/WebEyeTrack)
(MIT; MediaPipe face mesh + the BlazeGaze CNN with few-shot on-device personalisation, [paper](https://arxiv.org/abs/2508.19544)).
Everything runs in the browser; video never leaves the device.

On top of WebEyeTrack this package adds a coarse, robust "look at a corner, long-blink to select" interaction:

- **Guided calibration journey**: the route is drawn up front, then the dot rests on the centre and corners and travels along the screen edges, both diagonals and the middle lines (~40 s, all eight directions), with the route filling in green as you go. Frames are labelled with where the dot was ~180 ms earlier (eyes trail a moving dot), many frames per stop with outlier rejection (WebEyeTrack alone adapts on one click at a time). Four held-out quadrant checks then score it (good / ok / poor), and the result screen shows where the dot was, where the tracker thought you looked, the average miss in px, and your live gaze point. Recalibrate any time.
- **Quadrant highlight** (`GazeQuadrants`): the quadrant you look at lights up, with hysteresis at the borders so it doesn't flicker. Pass `useGaze({ grid: 3 })` or call `gaze.setGrid(3)` for a 3×3 grid (cells 0–8, row-major; `cellName(i, grid)` gives names).
- **Long blink to select**: eyes closed for `longBlinkMs` (default 400 ms) fires `onSelect(quadrant)`, using where you were looking just *before* the lids drooped. Lost faces don't count as blinks. Shorter blinks are reported through `onBlink(cell, ms)` when the eyes reopen, so a caller can count them (see `drafts/gaze-overlay` for a double-blink command).
- **Pick sounds**: `sound` (default on) plays a tone when a long blink selects. `soundStyle: "tones"` (default) is one sine note per cell. `soundStyle: "pick"` is Wink Wink, Nudge Nudge's design: a build-up while the eyes stay shut, starting only after `PICK_SOUND_GATE_MS` (150 ms) so ordinary blinks stay silent, then a confirm click as the pick lands.
- **Distance tuner** (`DistanceTuner`): a violin-tuner gauge at the top of the screen — too close / in range / too far, relative to the distance you calibrated at (±15%); sit about 1 m from the screen.
- **Steadier gaze**: One Euro filter + fixation dead-zone on top of WebEyeTrack's Kalman filter.
- Optional `clickRefine` drift correction (each click = "I'm looking here").

```jsx
import { useGaze, GazeCalibration, GazeQuadrants, DistanceTuner, QUADRANT_NAMES } from "react-gaze-tracker";

function App() {
  const gaze = useGaze({ onSelect: (q) => console.log("selected", QUADRANT_NAMES[q]) });
  const [cal, setCal] = useState(false);
  return (
    <>
      <button onClick={async () => { await gaze.start(); setCal(true); }}>Start eye tracking</button>
      <GazeCalibration gaze={gaze} active={cal} onDone={() => setCal(false)} />
      <GazeQuadrants gaze={gaze} labels={["Yes", "No", "Help", "Menu"]} />
      <DistanceTuner gaze={gaze} />
    </>
  );
}
```

Tests: `npm test` (calibration plan, lag labelling, quadrant hysteresis and scoring).

Setup:

- Serve the BlazeGaze weights at `<base>/web/model.json` (copy `web/` from WebEyeTrack's
  `js/examples/minimal-example/public/web`, ~660 KB), or pass `modelBaseUrl`.
- Needs HTTPS (or localhost) for camera access.
- The package ships TypeScript source (`exports` → `src/index.tsx`); your bundler (Vite etc.) compiles it.
  WebEyeTrack's source is vendored in `src/vendor/webeyetrack` (see its README for the pinned commit).
- Inference runs on the main thread: MediaPipe's loader does not work inside ES-module workers.

Tuning: lower `minCutoff` / larger `deadzonePx` = steadier but laggier; raise `beta` for faster response to real eye movements.
