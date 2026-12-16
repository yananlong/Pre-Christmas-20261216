import { createRoot } from "react-dom/client";
import "./app.css";
import App from "./App.jsx";
import { mountOverlay } from "../overlay/mount.jsx";

createRoot(document.getElementById("root")).render(<App />);
mountOverlay(); // same overlay the extension injects (skipped if the extension already did)
