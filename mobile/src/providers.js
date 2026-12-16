// Which model runs a browser task.
// A Modal API key (proxy token `wk-….ws-…`) replaces H Company whenever it is
// filled in, including when an H Company key is also present. The endpoint and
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

/** Resolved request target. `thinking` turns on H Company's thinking template flag. */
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
    name: 'H Company',
    kind: 'h',
    url: 'https://api.hcompany.ai/v1/chat/completions',
    key: String(s?.key || '').trim(),
    model: String(s?.model || '').trim() || 'holo3-1-35b-a3b',
    thinking: true,
  };
}

export function providerReady(s) {
  const p = resolveProvider(s);
  return !!(p.url && p.key && p.model);
}

export function missingProviderMessage(s) {
  if (s?.provider === 'openrouter') return 'Add an OpenRouter API key for this session.';
  if (usesModal(s) || s?.provider === 'modal') return 'Add your Modal API key, endpoint URL and model name. The Modal key replaces H Company.';
  return 'Add a Modal API key, endpoint URL and model name. That replaces the H Company key.';
}
