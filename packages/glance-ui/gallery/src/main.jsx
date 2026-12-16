import { createRoot } from "react-dom/client";
import "glance-ui/glance.css"; // tokens, components, motion: always

// ?surface=glance | ?surface=overlay renders ONLY that surface, full-window (see the Surfaces section).
const surface = new URLSearchParams(location.search).get("surface");
const root = createRoot(document.getElementById("root"));

async function main() {
  if (surface === "glance" || surface === "overlay") {
    if (surface === "glance") await import("glance-ui/shell.css"); // full-screen apps only
    const { Surface } = await import("./surfaces.jsx");
    root.render(<Surface kind={surface} />);
  } else {
    const { default: App } = await import("./App.jsx");
    root.render(<App />);
  }
}

main();
