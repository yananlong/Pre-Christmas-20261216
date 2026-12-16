// legacy provider Models API (OpenAI-compatible), same endpoint as drafts/demo.py.
// Docs: https://example.invalid
// Retired provider: no remote endpoint is configured.
export const API_URL = "";

export const MODELS = [
  { id: "legacy-model-1", label: "Legacy model 1 (retired)" },
  { id: "legacy-model-2", label: "Legacy model 2 (retired)" },
  { id: "legacy-model-3", label: "Legacy model 3 (retired)" },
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
  if (!API_URL || !key) throw new Error("This legacy provider is retired. Configure a supported provider.");
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(API_URL, {
      method: "POST", signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (r.ok) {
      const choice = (await r.json()).choices?.[0];
      if (!choice) throw new Error("legacy provider returned no choices");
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
    throw new Error(`legacy provider ${r.status}: ${text.slice(0, 300)}`);
  }
}

/** Pull the first JSON object out of a model reply (tolerates code fences / prose). */
export function parseJson(content) {
  if (!content) return null;
  const m = String(content).match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}
