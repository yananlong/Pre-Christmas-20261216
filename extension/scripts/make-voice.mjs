// Pre-renders the onboarding lines spoken before a Mistral key exists, using Voxtral TTS.
// Needs MISTRAL_API_KEY (or VOXTRAL_API_KEY). Output: public/voice/<id>.mp3, played by src/lib/voice.js.
// Re-run whenever the text in src/lib/lines.js or the voice in src/lib/storage.js changes.
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { PRERENDERED } from "../src/lib/lines.js";
import { DEFAULTS } from "../src/lib/storage.js";

const key = process.env.MISTRAL_API_KEY || process.env.VOXTRAL_API_KEY;
if (!key) { console.error("Set MISTRAL_API_KEY or VOXTRAL_API_KEY"); process.exit(1); }
const out = path.resolve(import.meta.dirname, "../public/voice");
mkdirSync(out, { recursive: true });
for (const [id, text] of Object.entries(PRERENDERED)) {
  const r = await fetch("https://api.mistral.ai/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: DEFAULTS.ttsModel, input: text, voice_id: DEFAULTS.voice, response_format: "mp3" }),
  });
  if (!r.ok) throw new Error(`${id}: ${r.status} ${await r.text()}`);
  writeFileSync(path.join(out, `${id}.mp3`), Buffer.from((await r.json()).audio_data, "base64"));
  console.log("wrote", id);
}
