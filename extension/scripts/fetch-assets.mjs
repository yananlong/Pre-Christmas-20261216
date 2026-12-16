// MV3 extensions cannot load remote code, so the MediaPipe runtime and face model are bundled.
// Copies the SIMD WASM build from node_modules and downloads the face landmarker model once.
import { copyFileSync, existsSync, mkdirSync, writeFileSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "public", "mediapipe");
const wasmOut = path.join(out, "wasm");
mkdirSync(wasmOut, { recursive: true });

const src = path.join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
for (const f of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
  copyFileSync(path.join(src, f), path.join(wasmOut, f));
}

const model = path.join(out, "face_landmarker.task");
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
if (!existsSync(model) || statSync(model).size < 1e6) {
  console.log("Downloading face landmarker model…");
  const r = await fetch(MODEL_URL);
  if (!r.ok) throw new Error(`Model download failed: HTTP ${r.status}`);
  writeFileSync(model, Buffer.from(await r.arrayBuffer()));
}
console.log("MediaPipe assets ready in public/mediapipe");
