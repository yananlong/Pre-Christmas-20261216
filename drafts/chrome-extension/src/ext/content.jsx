import { mountOverlay } from "../overlay/mount.jsx";

if (window.top === window) mountOverlay();
