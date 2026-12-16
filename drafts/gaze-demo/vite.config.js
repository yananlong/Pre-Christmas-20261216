import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5199,
    // react-gaze-tracker is a symlinked workspace package outside this folder.
    fs: { allow: [path.resolve(import.meta.dirname, "../..")] },
  },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["react-gaze-tracker"], include: ["@tensorflow/tfjs", "@mediapipe/tasks-vision", "ml-matrix"] },
});
