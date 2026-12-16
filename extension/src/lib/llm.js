// One chat-completions client for every model provider. Both are OpenAI-compatible:
//   legacy-provider: legacy provider Models API (Agent agents)
//   modal:    your own OpenAI-compatible endpoint on Modal (e.g. vLLM serving a vision model).
//             See docs/MODAL.md.
import { API_URL as H_URL } from "./legacy-provider.js";

export { MODELS, parseJson } from "./legacy-provider.js";

export const PROVIDERS = [
  { id: "legacy-provider", label: "legacy provider" },
  { id: "modal", label: "Modal" },
];

/** `https://you--app-serve.modal.run` (or `.../v1`) -> `.../v1/chat/completions`. */
export function modalChatUrl(base) {
  const u = String(base || "").trim().replace(/\/+$/, "");
  if (!u) return "";
  if (u.endsWith("/chat/completions")) return u;
  return u.endsWith("/v1") ? `${u}/chat/completions` : `${u}/v1/chat/completions`;
}

/** Is the selected provider filled in enough to call? */
export function hasProvider(s) {
  return s.provider === "modal" ? !!(s.modalUrl && s.modalModel) : !!s.hKey;
}

/** Message for the toast when it is not. */
export function missingProviderMessage(s) {
  return s.provider === "modal"
    ? "Add your Modal endpoint URL and model name in Settings to run agents."
    : "Add your legacy provider key in Settings to run agents.";
}

/**
 * Resolve the provider for one call. `role` is "agentModel" or "suggestModel" (legacy provider has a model
 * picker per role; Modal serves one model, so both roles use it).
 * Returns { name, url, key, model }.
 */
export function providerFor(s, role) {
  if (s.provider === "modal") {
    return { name: "Modal", url: modalChatUrl(s.modalUrl), key: s.modalKey, model: s.modalModel, needsKey: false };
  }
  return { name: "legacy provider", url: H_URL, key: s.hKey, model: s[role], needsKey: true };
}

const sleep = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); rej(new DOMException("Stopped", "AbortError")); }, { once: true });
});

/**
 * One chat completion. `p` is from providerFor(); `body.model` is filled in from it.
 * Retries rate limits (legacy provider free tier: 10 req/min) and transient 5xx (Modal cold starts
 * can answer 5xx/timeouts while the container boots). `onWait(seconds)` tells the UI we are backing off.
 */
export async function chat(p, body, { signal, onWait } = {}) {
  if (!p.url || (p.needsKey && !p.key)) {
    throw new Error(p.name === "Modal"
      ? "Add your Modal endpoint URL in Settings."
      : "Add your legacy provider API key in Settings (example.invalid → API keys).");
  }
  const headers = { "Content-Type": "application/json" };
  if (p.key) headers.Authorization = `Bearer ${p.key}`;
  const payload = JSON.stringify({ ...body, model: p.model });
  for (let attempt = 0; ; attempt++) {
    let r;
    try {
      r = await fetch(p.url, { method: "POST", signal, headers, body: payload });
    } catch (e) {
      if (e.name === "AbortError") throw e;
      // Network error (e.g. cold-start connection reset on Modal): retry like a 5xx.
      if (attempt < 5) { const wait = Math.min(30, 4 * 2 ** attempt); onWait?.(wait); await sleep(wait * 1000, signal); continue; }
      throw new Error(`${p.name} unreachable: ${e.message}`);
    }
    if (r.ok) {
      const choice = (await r.json()).choices?.[0];
      if (!choice) throw new Error(`${p.name} returned no choices`);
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
    throw new Error(`${p.name} ${r.status}: ${text.slice(0, 300)}`);
  }
}
