import { createRoot } from "react-dom/client";
import "./glass.css";
import App from "./App.jsx";

// MV3 forbids remote code: point MediaPipe at the copies bundled in the extension.
globalThis.__REACT_GAZE_ASSETS__ = {
  wasm: chrome.runtime.getURL("mediapipe/wasm"),
  faceModel: chrome.runtime.getURL("mediapipe/face_landmarker.task"),
};

createRoot(document.getElementById("root")).render(<App />);
