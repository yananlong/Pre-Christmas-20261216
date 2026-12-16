// Renders single frames of a video composition to out/frames/, for checking. Usage: node render-frames.mjs film 30 120 ...
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import path from "node:path";
const [id, ...frames] = process.argv.slice(2);
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts"), webpackOverride: (await import("./webpack-override.mjs")).default });
const composition = await selectComposition({ serveUrl, id });
for (const frame of frames.map(Number)) {
  await renderStill({ serveUrl, composition, frame, output: path.resolve(`out/frames/${id}-${String(frame).padStart(4, "0")}.png`) });
}
console.log("done");
