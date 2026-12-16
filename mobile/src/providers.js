// Which model runs a browser task.
// A Modal API key (proxy token `wk-….ws-…`) replaces the vision model whenever it is
// filled in, including when a vision model key is also present. The endpoint and
// model name have to be filled in too. OpenRouter stays its own provider.

export function modalChatUrl(base) {
  const raw = String(base || '').trim();
  if (!raw) return '';
  let url;
  try { url = new URL(raw); } catch { return ''; }
  if (url.protocol !== 'https:' || url.username || url.password) return '';
  const path = url.pathname.replace(/\/+$/, '');
  if (path.endsWith('/chat/completions')) return `${url.origin}${path}`;
  if (path.endsWith('/v1')) return `${url.origin}${path}/chat/completions`;
  return `${url.origin}${path}/v1/chat/completions`;
}

export function modalConfig(s) {
  const url = modalChatUrl(s?.modalUrl);
  const key = String(s?.modalKey || '').trim();
  const model = String(s?.modalModel || '').trim();
  return { url, key, model, ready: !!(url && key && model) };
}

export function usesModal(s) {
  if (s?.provider === 'openrouter') return false;
  return !!String(s?.modalKey || '').trim();
}

const VISION_API_URL = 'https://api.hcompany.ai/v1/chat/completions';
const VISION_MODEL = 'holo3-1-35b-a3b';

/** Resolved request target. `thinking` turns on the vision model's thinking template flag. */
export function resolveProvider(s) {
  if (s?.provider === 'openrouter' && !usesModal(s)) {
    return {
      name: 'OpenRouter',
      kind: 'openrouter',
      url: 'https://openrouter.ai/api/v1/chat/completions',
      key: String(s?.key || '').trim(),
      model: String(s?.model || '').trim() || 'openrouter/free',
      thinking: false,
    };
  }
  if (usesModal(s)) {
    const modal = modalConfig(s);
    return { name: 'Modal', kind: 'modal', url: modal.url, key: modal.key, model: modal.model, thinking: false };
  }
  return {
    name: 'Vision model',
    kind: 'h',
    url: VISION_API_URL,
    key: String(s?.key || '').trim(),
    model: String(s?.model || '').trim() || VISION_MODEL,
    thinking: true,
  };
}

export function providerReady(s) {
  const p = resolveProvider(s);
  return !!(p.url && p.key && p.model);
}

export function missingProviderMessage(s) {
  if (s?.provider === 'openrouter') return 'Add an OpenRouter API key for this session.';
  if (usesModal(s) || s?.provider === 'modal') return 'Add your Modal API key, endpoint URL and model name. The Modal key replaces the vision model key.';
  return 'Add a Modal API key, endpoint URL and model name. That replaces the vision model key.';
}
