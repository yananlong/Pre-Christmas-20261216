// Renders a video composition to out/<id>.mp4. Usage: node render-video.mjs draft10
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import path from "node:path";

const id = process.argv[2] ?? "draft10";
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts"), webpackOverride: (await import("./webpack-override.mjs")).default });
const composition = await selectComposition({ serveUrl, id });
let last = -1;
await renderMedia({
  serveUrl, composition, codec: "h264", crf: 14, x264Preset: "slow", outputLocation: path.resolve(`out/${id}.mp4`),
  onProgress: ({ progress }) => { const p = Math.floor(progress * 10); if (p !== last) { last = p; console.log(`${p * 10}%`); } },
});
console.log("rendered", path.resolve(`out/${id}.mp4`));
