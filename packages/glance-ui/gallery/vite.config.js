import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  // glance-ui (the design system) is used straight from packages/glance-ui/src — same aliasing as drafts/glance-demo.
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: [
      { find: /^glance-ui$/, replacement: path.resolve(import.meta.dirname, "../src/index.js") },
      { find: /^glance-ui\/(.*)\.css$/, replacement: path.resolve(import.meta.dirname, "../src") + "/$1.css" },
    ],
  },
  server: { port: 5220 },
  preview: { port: 5220 },
});
