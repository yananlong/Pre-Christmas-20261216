import { createRoot } from "react-dom/client";
import "eyenav-ui/eyenav.css"; // tokens, components, motion: always

// ?surface=eyenav | ?surface=overlay renders ONLY that surface, full-window (see the Surfaces section).
const surface = new URLSearchParams(location.search).get("surface");
const root = createRoot(document.getElementById("root"));

async function main() {
  if (surface === "eyenav" || surface === "overlay") {
    if (surface === "eyenav") await import("eyenav-ui/shell.css"); // full-screen apps only
    const { Surface } = await import("./surfaces.jsx");
    root.render(<Surface kind={surface} />);
  } else {
    const { default: App } = await import("./App.jsx");
    root.render(<App />);
  }
}

main();
