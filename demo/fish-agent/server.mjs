// Browser demo: serves the Fish call widget and mints one session token per call.
// The API key stays on this server and never reaches the browser.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { here, requireKey } from "./env.mjs";
import { VOICE_CHOICES, voiceFor, sessionOverrides } from "./voices.mjs";

const key = requireKey();
const stateFile = join(here, ".fish-agent.json");
const agentId = process.env.AGENT_ID || (existsSync(stateFile) && JSON.parse(readFileSync(stateFile, "utf8")).agent_id);
if (!agentId) {
  console.error("No agent yet. Run: node demo/fish-agent/setup-agent.mjs");
  process.exit(1);
}
const page = readFileSync(join(here, "index.html"));
const port = Number(process.env.PORT || 3000);

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) break;
  }
  try { return JSON.parse(raw || "{}"); } catch { return {}; }
}

createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/voices") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(VOICE_CHOICES));
  }
  if (req.method !== "POST" || req.url !== "/voice-session") {
    res.writeHead(200, { "Content-Type": "text/html" });
    return res.end(page);
  }
  try {
    const { voice } = await readJson(req);
    const upstream = await fetch("https://api.fish.audio/v1/agent/sessions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ agent_id: agentId, overrides: sessionOverrides(voice) }),
    });
    const body = await upstream.text();
    console.log(upstream.ok ? `session ${JSON.parse(body).session_id} (${voiceFor(voice).id})` : `failed ${upstream.status} ${body}`);
    res.writeHead(upstream.status, { "Content-Type": "application/json" });
    res.end(body);
  } catch (e) {
    console.error(e);
    res.writeHead(502).end();
  }
}).listen(port, "localhost", () => console.log(`open http://localhost:${port}`));
