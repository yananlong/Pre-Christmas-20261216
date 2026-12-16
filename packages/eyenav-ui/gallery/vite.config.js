import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  // eyenav-ui (the design system) is used straight from packages/eyenav-ui/src — same aliasing as drafts/eyenav-demo.
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: [
      { find: /^eyenav-ui$/, replacement: path.resolve(import.meta.dirname, "../src/index.js") },
      { find: /^eyenav-ui\/(.*)\.css$/, replacement: path.resolve(import.meta.dirname, "../src") + "/$1.css" },
    ],
  },
  server: { port: 5220 },
  preview: { port: 5220 },
});
