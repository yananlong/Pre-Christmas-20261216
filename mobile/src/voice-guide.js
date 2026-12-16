// Voice guide: a Fish Audio voice agent that narrates the app's intro and set-up.
// The voice list is shared with the web demo in demo/fish-agent/voices.mjs.
import { DEFAULT_VOICE, VOICE_CHOICES, sessionOverrides, voiceFor } from '../../demo/fish-agent/voices.mjs';

export { VOICE_CHOICES };

const STORE = 'eyenav.voiceGuide';
const AGENT_STORE = 'eyenav.voiceGuideAgent';
const SESSIONS_URL = 'https://api.fish.audio/v1/agent/sessions';

export function savedVoice(storage = globalThis.localStorage) {
  return voiceFor(storage?.getItem(STORE) || DEFAULT_VOICE).id;
}
export function saveVoice(id, storage = globalThis.localStorage) {
  storage?.setItem(STORE, voiceFor(id).id);
}
export function savedAgentId(storage = globalThis.localStorage) {
  return storage?.getItem(AGENT_STORE) || '';
}
export function saveAgentId(id, storage = globalThis.localStorage) {
  const value = String(id || '').trim();
  if (value) storage?.setItem(AGENT_STORE, value); else storage?.removeItem(AGENT_STORE);
}

export function voiceGuideReady({ apiKey, agentId }) {
  return !!(String(apiKey || '').trim() && String(agentId || '').trim());
}

/** Request for POST /v1/agent/sessions with the chosen voice. */
export function sessionRequest({ apiKey, agentId, voice }) {
  return {
    url: SESSIONS_URL,
    headers: { Authorization: `Bearer ${String(apiKey).trim()}`, 'Content-Type': 'application/json' },
    data: { agent_id: String(agentId).trim(), overrides: sessionOverrides(voice) },
  };
}

/**
 * Mints one single-use session token. `post` is CapacitorHttp.post on Android
 * (no CORS, the key never leaves the app shell) or a fetch-based stand-in.
 */
export async function createVoiceSession(settings, post) {
  if (!voiceGuideReady(settings)) throw new Error('Add a Fish Audio API key and agent ID first.');
  const response = await post({ ...sessionRequest(settings), connectTimeout: 15000, readTimeout: 30000 });
  const body = typeof response.data === 'string' ? JSON.parse(response.data || '{}') : response.data;
  if (response.status < 200 || response.status >= 300) {
    const reason = response.status === 409 ? 'the agent has no published version'
      : response.status === 429 ? 'too many calls at once, try again in a few seconds'
      : `HTTP ${response.status}`;
    throw new Error(`Fish Audio refused the call: ${reason}.`);
  }
  if (!body?.token) throw new Error('Fish Audio returned no session token.');
  return body;
}
