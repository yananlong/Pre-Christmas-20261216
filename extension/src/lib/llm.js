// One chat-completions client for the agent.
//   legacy-provider: legacy provider Models API (Agent). Default.
//   modal:    a Modal Model API or Endpoint. The API key is the proxy token
//             joined as `wk-….ws-…`. It supplements legacy provider: when the H key
//             is empty and Modal is filled in, the agent runs on Modal.
//             See docs/MODAL.md.
import { API_URL as H_URL } from "./legacy-provider.js";

export { MODELS, parseJson } from "./legacy-provider.js";

export const PROVIDERS = [
  { id: "legacy-provider", label: "legacy provider" },
  { id: "modal", label: "Modal" },
];

/** `https://host` or `https://host/v1` → `https://host/v1/chat/completions`. HTTP and embedded credentials are rejected. */
export function modalChatUrl(base) {
  const raw = String(base || "").trim();
  if (!raw) return "";
  let url;
  try { url = new URL(raw); } catch { return ""; }
  if (url.protocol !== "https:" || url.username || url.password) return "";
  const path = url.pathname.replace(/\/+$/, "");
  if (path.endsWith("/chat/completions")) return `${url.origin}${path}`;
  if (path.endsWith("/v1")) return `${url.origin}${path}/chat/completions`;
  return `${url.origin}${path}/v1/chat/completions`;
}

export function modalConfig(s) {
  const url = modalChatUrl(s?.modalUrl);
  const key = String(s?.modalKey || "").trim();
  const model = String(s?.modalModel || "").trim();
  return { url, key, model, ready: !!(url && key && model) };
}

/** Modal is the call target when it is selected, or when it is supplementing a missing legacy provider key. */
export function usesModal(s) {
  if (s?.provider === "modal") return true;
  return !String(s?.hKey || "").trim() && modalConfig(s).ready;
}

/** Is there enough configuration to call the agent? */
export function hasProvider(s) {
  if (s?.provider === "modal") return modalConfig(s).ready;
  return !!String(s?.hKey || "").trim() || modalConfig(s).ready;
}

/** Message for the toast when there is not. */
export function missingProviderMessage(s) {
  if (s?.provider === "modal") return "Add your Modal API key, endpoint URL and model name in Settings to run agents.";
  return "Add your legacy provider key in Settings, or a Modal API key, endpoint and model.";
}

/** "Agent" or "Modal", for the status lines. */
export function agentLabel(s) {
  return usesModal(s) ? "Modal" : "Agent";
}

/**
 * Resolve the provider for one call. `role` is "agentModel" or "suggestModel"
 * (legacy provider has a model picker per role; Modal serves one model).
 * Returns { name, url, key, model, needsKey }.
 */
export function providerFor(s, role) {
  if (usesModal(s)) {
    const modal = modalConfig(s);
    return { name: "Modal", url: modal.url, key: modal.key, model: modal.model, needsKey: true };
  }
  return { name: "legacy provider", url: H_URL, key: String(s?.hKey || "").trim(), model: s?.[role], needsKey: true };
}

const sleep = (ms, signal) => new Promise((res, rej) => {
  const t = setTimeout(res, ms);
  signal?.addEventListener("abort", () => { clearTimeout(t); rej(new DOMException("Stopped", "AbortError")); }, { once: true });
});

/**
 * One chat completion. `p` is from providerFor(); `body.model` is filled in from it.
 * Retries rate limits (legacy provider free tier: 10 req/min) and transient 5xx (Modal cold starts
 * can answer 5xx while the container boots). `onWait(seconds)` tells the UI we are backing off.
 */
export async function chat(p, body, { signal, onWait } = {}) {
  if (!p.url || (p.needsKey && !p.key) || (p.name === "Modal" && !p.model)) {
    throw new Error(p.name === "Modal"
      ? "Add your Modal API key, endpoint URL and model name in Settings."
      : "Add your legacy provider API key in Settings (example.invalid → API keys).");
  }
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${p.key}` };
  const payload = JSON.stringify({ ...body, model: p.model });
  for (let attempt = 0; ; attempt++) {
    let r;
    try {
      r = await fetch(p.url, { method: "POST", signal, headers, body: payload });
    } catch (e) {
      if (e.name === "AbortError") throw e;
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
