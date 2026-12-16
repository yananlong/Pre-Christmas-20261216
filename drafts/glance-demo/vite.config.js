import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  // react-gaze-tracker has its own node_modules (it needs tfjs / mediapipe); make sure only one React is used.
  // glance-ui (the design system) is used straight from packages/glance-ui/src.
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: [
      { find: /^glance-ui$/, replacement: path.resolve(import.meta.dirname, "../../packages/glance-ui/src/index.js") },
      { find: /^glance-ui\/(.*)\.css$/, replacement: path.resolve(import.meta.dirname, "../../packages/glance-ui/src") + "/$1.css" },
    ],
  },
  // Reuse the BlazeGaze weights (web/model.json) that gaze-demo already ships.
  publicDir: path.resolve(import.meta.dirname, "../gaze-demo/public"),
  server: {
    port: 5200,
    // Voice (Voxtral TTS/STT) goes through the local key-holding server: node drafts/chrome-extension/server/index.mjs
    proxy: { "/api": "http://127.0.0.1:8787" },
    // react-gaze-tracker is a symlinked package outside this folder.
    fs: { allow: [path.resolve(import.meta.dirname, "../..")] },
  },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["react-gaze-tracker"], include: ["@tensorflow/tfjs", "@mediapipe/tasks-vision", "ml-matrix"] },
});
