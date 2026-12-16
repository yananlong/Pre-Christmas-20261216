import { createRoot } from "react-dom/client";
import css from "./overlay.css?inline";
import Overlay from "./Overlay.jsx";

export const HOST_ID = "gazeaid-host";

/** Mounts the overlay in a Shadow DOM so page styles and ours never collide. Idempotent. */
export function mountOverlay() {
  if (document.getElementById(HOST_ID)) return;
  const host = document.createElement("div");
  host.id = HOST_ID;
  host.style.cssText = "all:initial;position:fixed;inset:auto 0 0 auto;z-index:2147483647;";
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = css;
  const mountPoint = document.createElement("div");
  shadow.append(style, mountPoint);
  document.documentElement.appendChild(host);
  createRoot(mountPoint).render(<Overlay host={host} />);
}
