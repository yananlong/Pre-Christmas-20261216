// Eye-tracking adapter for the Wink Wink, Nudge Nudge extension — STRETCH, not wired into the build yet.
//
// This module shows exactly where react-gaze-tracker plugs in. It is NOT imported by
// index.jsx: bundling react-gaze-tracker (@tensorflow/tfjs + @mediapipe/tasks-vision) into the
// single classic content.js is what remains to be solved (see README, "Eye tracking").
//
// Wiring, once the bundling works — mirror drafts/gaze-overlay/src/App.jsx:
//
//   import { useGaze, createDoubleBlink } from "react-gaze-tracker";
//
//   const gazeRef = useRef(null);   // latest gaze point { x, y, t }
//   const blinkRef = useRef(0);     // long-blink progress 0..1
//
//   const doubles = createDoubleBlink((cell) => { if (input.current.mode === "eyes") ui.current?.command(); });
//   const gaze = useGaze({
//     grid: 3,
//     longBlinkMs: 400,
//     sound: false,
//     modelBaseUrl: chrome.runtime.getURL("web/"),   // weights copied to dist/web at build time
//     onGaze: (p) => { gazeRef.current = { x: p.x, y: p.y, t: performance.now() }; },
//     onSelect: () => { if (input.current.mode === "eyes") ui.current?.select(); },
//     onBlink: (cell, ms) => doubles.blink(cell, ms),
//   });
//
//   input.current = {
//     mode: "eyes",
//     getPoint: () => { const g = gazeRef.current; return g && performance.now() - g.t < 300 ? g : null; },
//     getBlink: () => blinkRef.current,
//   };
//
// Remaining work to make this live: (1) a build that emits the tracker as a second content script
// or a dynamically injected module the content script can import; (2) per-site camera permission
// (chrome.permissions.request({ permissions: ["camera"] }) is not available to content scripts —
// it must be requested from the popup/options page, or the user grants it via the site's camera
// permission); (3) a calibration UI inside the shadow root (GazeCalibration from react-gaze-tracker).
