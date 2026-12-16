// Local backend: keeps API keys off the client. Binds to 127.0.0.1 only.
//   POST /api/vision  {image(dataURL), question, context?}  -> legacy provider (Agent)
//   POST /api/tts     {text, voice_id?}                     -> Mistral Voxtral TTS
//   POST /api/stt     {audio(base64), mime, language?}               -> Mistral Voxtral transcription
//   POST /api/ticket  {page, step, summary, details?}       -> Zendesk
//   GET  /api/health
import http from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".."); // repo root (.env lives here)
const envFile = path.join(root, ".env");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#") || !t.includes("=")) continue;
    const i = t.indexOf("=");
    const k = t.slice(0, i).trim();
    const v = t.slice(i + 1).trim().replace(/^['"]|['"]$/g, "");
    if (v && !(k in process.env)) process.env[k] = v;
  }
}
const env = (k, d = "") => process.env[k] || d;
const PORT = Number(env("PORT", 8787));
const VISION_MODEL = env("LEGACY_PROVIDER_MODEL", "legacy-model-1");
const TTS_MODEL = env("MISTRAL_TTS_MODEL", "voxtral-mini-tts-3-0");
const TTS_VOICE = env("MISTRAL_TTS_VOICE", "gb_jane_neutral");
const STT_MODEL = env("MISTRAL_STT_MODEL", "voxtral-mini-transcribe-3");

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const VISION_SYSTEM = `You are an accessibility assistant looking at a screenshot of a web page. The user may have low vision, motor or cognitive difficulties. Be brief, concrete and kind (max 3 short sentences).
Reply with ONLY a JSON object: {"answer": string, "target": {"x": number, "y": number} | null}.
"answer" is plain spoken-English text (no markdown). "target" is the pixel position in the screenshot of the single most useful element to click or fill next, or null if not applicable.`;

async function vision({ image, question, context }) {
  const key = env("LEGACY_PROVIDER_API_KEY");
  if (!key) throw new HttpError(501, "LEGACY_PROVIDER_API_KEY not set in .env");
  if (!image) throw new HttpError(400, "image required");
  const r = await fetch("https://example.invalid/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: VISION_MODEL,
      max_tokens: 400,
      messages: [
        { role: "system", content: VISION_SYSTEM },
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: image } },
            { type: "text", text: [context, question || "Describe this page and what I should do next."].filter(Boolean).join("\n") },
          ],
        },
      ],
    }),
  });
  const body = await r.text();
  if (!r.ok) throw new HttpError(502, `legacy provider ${r.status}: ${body.slice(0, 300)}`);
  const raw = JSON.parse(body).choices?.[0]?.message?.content ?? "";
  return { ...parseVision(raw), raw };
}

function parseVision(raw) {
  const m = raw.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const j = JSON.parse(m[0]);
      const t = j.target;
      return {
        answer: String(j.answer ?? "").trim() || raw,
        target: t && Number.isFinite(+t.x) && Number.isFinite(+t.y) ? { x: +t.x, y: +t.y } : null,
      };
    } catch { /* fall through */ }
  }
  return { answer: raw.trim(), target: null };
}

async function tts({ text, voice_id }) {
  const key = env("VOXTRAL_API_KEY");
  if (!key) throw new HttpError(501, "VOXTRAL_API_KEY not set in .env");
  if (!text) throw new HttpError(400, "text required");
  const r = await fetch("https://api.mistral.ai/v1/audio/speech", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: TTS_MODEL, input: text.slice(0, 2000), voice_id: voice_id || TTS_VOICE, response_format: "mp3" }),
  });
  const body = await r.text();
  if (!r.ok) throw new HttpError(502, `Mistral TTS ${r.status}: ${body.slice(0, 300)}`);
  return { audio_data: JSON.parse(body).audio_data, mime: "audio/mpeg" };
}

async function stt({ audio, mime, language }) {
  const key = env("VOXTRAL_API_KEY");
  if (!key) throw new HttpError(501, "VOXTRAL_API_KEY not set in .env");
  if (!audio) throw new HttpError(400, "audio required");
  const form = new FormData();
  form.set("model", STT_MODEL);
  if (language && /^[a-z]{2}$/.test(language)) form.set("language", language);
  const ext = (mime || "audio/webm").includes("ogg") ? "ogg" : (mime || "").includes("mp4") ? "mp4" : "webm";
  form.set("file", new Blob([Buffer.from(audio, "base64")], { type: mime || "audio/webm" }), `speech.${ext}`);
  const r = await fetch("https://api.mistral.ai/v1/audio/transcriptions", {
    method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form,
  });
  const body = await r.text();
  if (!r.ok) throw new HttpError(502, `Mistral STT ${r.status}: ${body.slice(0, 300)}`);
  return { text: JSON.parse(body).text ?? "" };
}

let lastTicketAt = 0;
async function ticket({ page, step, summary, details }) {
  const sub = env("ZENDESK_SUBDOMAIN"), email = env("ZENDESK_EMAIL");
  const secret = env("ZENDESK_API_TOKEN") ? `${email}/token:${env("ZENDESK_API_TOKEN")}` : `${email}:${env("ZENDESK_PASSWORD")}`;
  if (!sub || !email || secret.endsWith(":")) throw new HttpError(501, "Zendesk credentials not set in .env");
  if (Date.now() - lastTicketAt < 10_000) throw new HttpError(429, "Ticket rate limit: wait a few seconds");
  lastTicketAt = Date.now();
  const r = await fetch(`https://${sub}.zendesk.com/api/v2/tickets.json`, {
    method: "POST",
    headers: { Authorization: "Basic " + Buffer.from(secret).toString("base64"), "Content-Type": "application/json" },
    body: JSON.stringify({
      ticket: {
        subject: `[Friction] ${page} – ${step}`.slice(0, 200),
        comment: { body: `${summary}\n\n${details || ""}`.trim() },
        tags: ["accessibility", "friction", "auto-detected"],
        priority: "normal",
      },
    }),
  });
  const body = await r.text();
  if (!r.ok) throw new HttpError(502, `Zendesk ${r.status}: ${body.slice(0, 300)}`);
  const t = JSON.parse(body).ticket;
  return { id: t.id, url: `https://${sub}.zendesk.com/agent/tickets/${t.id}` };
}

const routes = {
  "POST /api/vision": vision,
  "POST /api/tts": tts,
  "POST /api/stt": stt,
  "POST /api/ticket": ticket,
  "GET /api/health": async () => ({
    ok: true,
    vision: !!env("LEGACY_PROVIDER_API_KEY"),
    voice: !!env("VOXTRAL_API_KEY"),
    zendesk: !!(env("ZENDESK_SUBDOMAIN") && env("ZENDESK_EMAIL") && (env("ZENDESK_API_TOKEN") || env("ZENDESK_PASSWORD"))),
  }),
};

http.createServer(async (req, res) => {
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "content-type",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  };
  const send = (status, obj) => { res.writeHead(status, { ...cors, "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
  if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
  const handler = routes[`${req.method} ${req.url.split("?")[0]}`];
  if (!handler) return send(404, { error: "not found" });
  try {
    let body = {};
    if (req.method === "POST") {
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > 25e6) throw new HttpError(413, "too large"); chunks.push(c); }
      body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
    }
    send(200, await handler(body));
  } catch (e) {
    console.error(`${req.method} ${req.url}:`, e.message);
    send(e.status || 500, { error: e.message });
  }
}).listen(PORT, "127.0.0.1", () => console.log(`GazeAid server on http://localhost:${PORT}`));
