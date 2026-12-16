// The app's page overlay, injected into every page as content.js.
// It draws what the side panel tells it to: calibration, the gaze grid, the gaze point,
// and the agent's cursor and status. Written with React components; the build swaps in
// Preact (same API, about 5 KB instead of about 60 KB) because this script runs on every page.
import { createRoot } from "react-dom/client";
import tokens from "./tokens.css?inline";
import styles from "./overlay.css?inline";
import { Overlay } from "./components/Overlay.jsx";
import { store } from "./store.js";
import { connectPanel } from "./bridge.js";

function mount() {
  const host = document.createElement("eyenav-overlay");
  host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;";
  // A closed shadow root keeps the page's CSS out and ours in.
  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = tokens + styles;
  const app = document.createElement("div");
  shadow.append(style, app);
  (document.documentElement || document.body).appendChild(host);

  loadFonts();
  createRoot(app).render(<Overlay />);
  connectPanel({ store, host });
}

// Hyperlegible Sans ships inside the extension. @font-face does not work inside a shadow root,
// so the faces are added to the page's font set. Loading them from bytes avoids the page's
// font rules; if anything fails, the overlay falls back to the system font.
const FACES = [["Regular", "400"], ["Medium", "500"], ["Bold", "700"]];
function loadFonts() {
  if (window.__eyenavFonts) return;
  window.__eyenavFonts = true;
  FACES.forEach(async ([name, weight]) => {
    try {
      const res = await fetch(chrome.runtime.getURL(`fonts/HyperlegibleSans-${name}.woff2`));
      const face = new FontFace("Hyperlegible Sans", await res.arrayBuffer(), { weight });
      document.fonts.add(await face.load());
    } catch { /* system font */ }
  });
}

// Runs last, so everything above is defined. Injected twice (manifest and the panel)? Mount once.
if (!window.__eyenavOverlay) {
  window.__eyenavOverlay = true;
  mount();
}
