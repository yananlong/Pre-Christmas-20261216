// Packs dist/ into release/glance.zip (Load unpacked / drag-and-drop) and release/glance.crx.
// The CRX signing key lives in extension/key.pem (gitignored). It is created on first run;
// keep it to keep the same extension ID across builds.
import crx3 from "crx3";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist");
const out = path.join(root, process.env.PACK_OUT || "release");
// release/ is committed. A build made with src/lib/keys.local.js has the keys inside it, so it must
// never land there. Remove the file to pack for release, or set PACK_OUT=release/local (gitignored).
const privateOut = path.join(root, "release", "local");
if (existsSync(path.join(root, "src/lib/keys.local.js")) && out !== privateOut && !out.startsWith(privateOut + path.sep)) {
  console.error("Not packing: src/lib/keys.local.js exists, so this build contains your API keys.\nMove the file away to pack the release, or run PACK_OUT=release/local npm run pack for a private zip.");
  process.exit(1);
}
mkdirSync(out, { recursive: true });
const { version } = JSON.parse(readFileSync(path.join(dist, "manifest.json"), "utf8"));

await crx3([dist], {
  keyPath: path.join(root, "key.pem"),
  crxPath: path.join(out, "glance.crx"),
  zipPath: path.join(out, "glance.zip"),
});
console.log(`Packed v${version} -> release/glance.zip, release/glance.crx`);
