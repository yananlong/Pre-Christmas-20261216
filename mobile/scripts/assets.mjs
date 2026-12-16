import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'public/mediapipe');
await mkdir(path.join(out, 'wasm'), { recursive: true });
await mkdir(path.join(root, 'public/web'), { recursive: true });
for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm', 'vision_wasm_nosimd_internal.js', 'vision_wasm_nosimd_internal.wasm']) {
  await copyFile(path.join(root, 'node_modules/@mediapipe/tasks-vision/wasm', f), path.join(out, 'wasm', f));
}
for (const f of ['model.json', 'group1-shard1of1.bin']) {
  await copyFile(path.join(root, '../extension/public/web', f), path.join(root, 'public/web', f));
}
const modelPath = path.join(out, 'face_landmarker.task');
const expected = '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff';
let bytes;
try { bytes = await readFile(modelPath); } catch { /* first build */ }
if (!bytes || createHash('sha256').update(bytes).digest('hex') !== expected) {
  const r = await fetch('https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task');
  if (!r.ok) throw new Error(`Face model download failed: ${r.status}`);
  bytes = Buffer.from(await r.arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex') !== expected) throw new Error('Face model checksum did not match.');
  await writeFile(modelPath, bytes);
}
console.log('Local gaze assets ready.');
