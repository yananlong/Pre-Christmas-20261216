import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Builds the extension pages (side panel + camera permission page) into dist/.
// public/ (manifest, background, content script, model weights, icons) is copied verbatim.
export default defineConfig({
  plugins: [react()],
  base: "",
  resolve: { dedupe: ["react", "react-dom", "@tensorflow/tfjs", "@mediapipe/tasks-vision", "ml-matrix"] },
  build: {
    outDir: process.env.GLANCE_OUT || "dist",
    emptyOutDir: true,
    target: "chrome120",
    chunkSizeWarningLimit: 4000,
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: {
        sidepanel: path.resolve(import.meta.dirname, "sidepanel.html"),
        permission: path.resolve(import.meta.dirname, "permission.html"),
      },
    },
  },
});
