// Builds the unpacked extension into dist-ext/ (load via chrome://extensions → Load unpacked).
import { build } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cpSync, rmSync } from "node:fs";

const watch = process.argv.includes("--watch");
const out = "dist-ext";
rmSync(out, { recursive: true, force: true });

// Content scripts & service workers are built as self-contained IIFEs.
for (const [entry, name, first] of [["src/ext/content.jsx", "content", true], ["src/ext/background.js", "background", false]]) {
  await build({
    configFile: false,
    logLevel: "warn",
    plugins: [react(), tailwindcss()],
    define: { "process.env.NODE_ENV": JSON.stringify(watch ? "development" : "production") },
    build: {
      outDir: out, emptyOutDir: false, minify: !watch, sourcemap: watch, watch: watch ? {} : null,
      lib: { entry, formats: ["iife"], name: `gazeaid_${name}`, fileName: () => `${name}.js` },
    },
  });
}
cpSync("extension/manifest.json", `${out}/manifest.json`);
console.log(`Built ${out}/ ${watch ? "(watching content/background)" : ""}`);
