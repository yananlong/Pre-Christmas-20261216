import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Builds the page overlay (src/overlay) into dist/content.js, the script injected into every page.
// The components use the normal React API. Here "react" resolves to Preact's compat layer,
// which keeps the script about 5 KB of framework instead of about 60 KB on every page.
// Content scripts cannot be ES modules, so the output is a single self-running file.
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  resolve: {
    alias: [
      { find: /^react-dom\/client$/, replacement: "preact/compat/client" },
      { find: /^react-dom$/, replacement: "preact/compat" },
      { find: /^react\/jsx-runtime$/, replacement: "preact/jsx-runtime" },
      { find: /^react\/jsx-dev-runtime$/, replacement: "preact/jsx-dev-runtime" },
      { find: /^react$/, replacement: "preact/compat" },
    ],
  },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: process.env.GLANCE_OUT || "dist",
    emptyOutDir: false,
    target: "chrome120",
    lib: {
      entry: path.resolve(import.meta.dirname, "src/overlay/main.jsx"),
      formats: ["iife"],
      name: "GlanceOverlay",
      fileName: () => "content.js",
    },
  },
});
