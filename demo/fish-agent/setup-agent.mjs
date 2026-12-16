// Creates (or updates) the Fish voice agent and publishes it. Safe to re-run.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { here, requireKey } from "./env.mjs";
import { SYSTEM_PROMPT, FIRST_MESSAGE } from "./prompt.mjs";

const key = requireKey();
const API = "https://api.fish.audio/v1/agent";
const stateFile = join(here, ".fish-agent.json");
const VOICE_ID = process.env.FISH_VOICE_ID || "802e3bc2b27e49c2995d23ef70e6ac89";

async function call(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return text ? JSON.parse(text) : {};
}

const config = {
  prompt: { system_prompt: SYSTEM_PROMPT, first_message_mode: "fixed", first_message: FIRST_MESSAGE },
  voice: { voice_id: VOICE_ID },
};

let agentId = process.env.AGENT_ID || (existsSync(stateFile) && JSON.parse(readFileSync(stateFile, "utf8")).agent_id);
if (agentId) {
  await call("PATCH", `/agents/${agentId}/config`, config);
  console.log("updated agent", agentId);
} else {
  const created = await call("POST", "/agents", { name: "Wink Wink, Nudge Nudge voiceover guide", config });
  agentId = created.agent_id;
  writeFileSync(stateFile, JSON.stringify({ agent_id: agentId }, null, 2) + "\n");
  console.log("created agent", agentId);
}
const pub = await call("POST", `/agents/${agentId}/publish`);
console.log("published version", pub.version_number ?? "");
console.log(`console: https://fish.audio/app/agents/${agentId}`);
