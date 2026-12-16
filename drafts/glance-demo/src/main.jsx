import { createRoot } from "react-dom/client";
import { playCellTone } from "react-gaze-tracker";
import { setSelectSound } from "glance-ui";
import App from "./App.jsx";
import "glance-ui/glance.css";
import "glance-ui/shell.css";

setSelectSound(playCellTone); // each cell sounds its note when chosen (C major, top-left = C)

// No StrictMode: it double-runs effects, which would open the camera twice.
createRoot(document.getElementById("root")).render(<App />);
