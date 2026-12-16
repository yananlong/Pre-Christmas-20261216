// H Company Models API (OpenAI-compatible), same endpoint as drafts/demo.py.
// Docs: https://hub.hcompany.ai/models-api/build-an-agent/function-calling
export const API_URL = "https://api.hcompany.ai/v1/chat/completions";

export const MODELS = [
  { id: "holo3-1-35b-a3b", label: "Holo3.1 35B-A3B (free tier)" },
  { id: "holo4-35b-a3b", label: "Holo4 35B-A3B (fastest)" },
  { id: "holo4-27b", label: "Holo4 27B (most capable)" },
];

const sleep = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); rej(new DOMException("Stopped", "AbortError")); }, { once: true });
});

/**
 * One chat completion. Retries rate limits (free tier: 10 req/min) and transient 5xx.
 * `onWait(seconds)` is told when we are backing off, so the UI can say so.
 */
export async function chat(key, body, { signal, onWait } = {}) {
  if (!key) throw new Error("Add your H Company API key in Settings (platform.hcompany.ai → API keys).");
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(API_URL, {
      method: "POST", signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.ok) {
      const choice = (await r.json()).choices?.[0];
      if (!choice) throw new Error("H Company returned no choices");
      return choice;
    }
    const text = await r.text();
    if ((r.status === 429 || r.status >= 500) && attempt < 5) {
      const ra = Number(r.headers.get("retry-after"));
      const wait = Number.isFinite(ra) && ra > 0 ? ra : Math.min(30, 4 * 2 ** attempt);
      onWait?.(wait);
      await sleep(wait * 1000, signal);
      continue;
    }
    throw new Error(`H Company ${r.status}: ${text.slice(0, 300)}`);
  }
}

/** Pull the first JSON object out of a model reply (tolerates code fences / prose). */
export function parseJson(content) {
  if (!content) return null;
  const m = String(content).match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}
