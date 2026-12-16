import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Local simulator: the real side panel and the real page overlay side by side in one browser tab,
// with no extension installed. The mouse stands in for the eyes and the Space key for the eyelids.
// Builds dist/sim/panel.html; sim/index.html and sim/page.html are copied next to it as they are.
// Open http://localhost:5300/sim/ after serving dist/.
const here = import.meta.dirname;
export default defineConfig({
  plugins: [react()],
  base: "/",
  publicDir: false,
  resolve: {
    alias: { "react-gaze-tracker": path.resolve(here, "sim/mockGaze.js") },
    dedupe: ["react", "react-dom"],
  },
  build: {
    outDir: process.env.GLANCE_OUT || "dist",
    emptyOutDir: false,
    target: "chrome120",
    chunkSizeWarningLimit: 4000,
    modulePreload: { polyfill: false },
    rollupOptions: { input: { simpanel: path.resolve(here, "sim/panel.html") } },
  },
});
