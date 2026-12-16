// Tiny .env loader (no dependencies). Real environment variables win over .env.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { TEMP_FISH_API_KEY, TEMP_FISH_AGENT_ID } from "./temp-key.mjs";

export const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..");

for (const file of [join(root, ".env"), join(here, ".env")]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

// Temporary hard-coded fallback (see temp-key.mjs).
process.env.FISH_API_KEY ||= TEMP_FISH_API_KEY;
if (!process.env.AGENT_ID && !existsSync(join(here, ".fish-agent.json"))) process.env.AGENT_ID = TEMP_FISH_AGENT_ID;

export function requireKey() {
  if (!process.env.FISH_API_KEY) {
    console.error("FISH_API_KEY is missing. Add this line to .env in the repo root:\n  FISH_API_KEY=your_key");
    process.exit(1);
  }
  return process.env.FISH_API_KEY;
}
