// Build the MV3 extension into dist/ (loadable with "Load unpacked").
//   1. copy the BlazeGaze model weights (drafts/gaze-demo/public/web) so the content script can
//      fetch them via web_accessible_resources (chrome-extension://<id>/web/model.json)
//   2. vite-build the content script as one self-contained classic script (content.js)
//   3. vite-build the background service worker (background.js)
//   4. public/manifest.json is copied to dist/ by vite's publicDir in both builds
import { cpSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { shared } from "../vite.config.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const outDir = path.join(root, "dist");

// 1. model weights for the eye-tracking adapter (see src/content/eyes.js)
mkdirSync(path.join(outDir, "web"), { recursive: true });
cpSync(path.resolve(root, "../gaze-demo/public/web"), path.join(outDir, "web"), { recursive: true });
console.log("copied gaze-demo/public/web -> dist/web");

// 2. content script: one classic script, no imports left (content scripts are not modules)
await build({
  ...shared,
  build: {
    outDir,
    emptyOutDir: false,
    minify: true,
    rollupOptions: {
      input: path.join(root, "src/content/index.jsx"),
      output: { format: "iife", entryFileNames: "content.js", inlineDynamicImports: true },
    },
  },
});

// 3. background service worker: one classic script too
await build({
  ...shared,
  build: {
    outDir,
    emptyOutDir: false,
    minify: true,
    rollupOptions: {
      input: path.join(root, "src/background.js"),
      output: { format: "iife", entryFileNames: "background.js", inlineDynamicImports: true },
    },
  },
});

// public/manifest.json is copied into dist/ by vite's publicDir during the builds above.
console.log("built dist/");
