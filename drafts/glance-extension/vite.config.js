import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Shared Vite config for both extension entries (content script + background worker).
// glance-ui (the design system) is used straight from packages/glance-ui/src, exactly like
// drafts/glance-demo/vite.config.js. The ?inline variants let the content script pull the CSS
// in as a string so it can be injected into the Shadow DOM root.
export const shared = {
  plugins: [react()],
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: [
      { find: /^glance-ui\/(.*)\.css\?(.*)$/, replacement: path.resolve(import.meta.dirname, "../../packages/glance-ui/src") + "/$1.css?$2" },
      { find: /^glance-ui$/, replacement: path.resolve(import.meta.dirname, "../../packages/glance-ui/src/index.js") },
      { find: /^glance-ui\/(.*)\.css$/, replacement: path.resolve(import.meta.dirname, "../../packages/glance-ui/src") + "/$1.css" },
    ],
  },
  logLevel: "warn",
};

export default defineConfig(shared);
