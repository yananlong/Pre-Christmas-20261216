import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VOICE_CHOICES, createVoiceSession, savedVoice, saveVoice, sessionRequest, voiceGuideReady } from '../src/voice-guide.js';
import { VOICES } from '../../demo/fish-agent/voices.mjs';

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

test('the picker lists every voice without exposing voice ids', () => {
  assert.equal(VOICE_CHOICES.length, VOICES.length);
  for (const v of VOICE_CHOICES) assert.equal(v.voiceId, undefined);
  assert.equal(new Set(VOICES.map((v) => v.voiceId)).size, VOICES.length);
  for (const v of VOICES) assert.match(v.voiceId, /^[0-9a-f]{32}$/);
});

test('the chosen voice is saved and unknown ids fall back to the default', () => {
  const store = memory();
  assert.equal(savedVoice(store), 'presenter');
  saveVoice('narrator', store);
  assert.equal(savedVoice(store), 'narrator');
  store.setItem('glance.voiceGuide', 'nobody');
  assert.equal(savedVoice(store), 'presenter');
});

test('sessions carry the voice as a per-call override', () => {
  const req = sessionRequest({ apiKey: ' k ', agentId: ' a ', voice: 'explainer' });
  assert.equal(req.url, 'https://api.fish.audio/v1/agent/sessions');
  assert.equal(req.headers.Authorization, 'Bearer k');
  assert.deepEqual(req.data, { agent_id: 'a', overrides: { voice_id: '536d3a5e000945adb7038665781a4aca', language: 'en' } });
  const fr = sessionRequest({ apiKey: 'k', agentId: 'a', voice: 'francais' }).data.overrides;
  assert.equal(fr.language, 'fr');
  assert.match(fr.first_message, /^Bonjour/);
});

test('createVoiceSession needs a key and agent, and reports refusals', async () => {
  assert.equal(voiceGuideReady({ apiKey: '', agentId: 'a' }), false);
  await assert.rejects(createVoiceSession({ apiKey: '', agentId: '' }, async () => ({})), /API key and agent ID/);
  await assert.rejects(createVoiceSession({ apiKey: 'k', agentId: 'a' }, async () => ({ status: 409, data: {} })), /no published version/);
  const token = await createVoiceSession({ apiKey: 'k', agentId: 'a', voice: 'friendly' }, async (o) => {
    assert.equal(o.data.overrides.voice_id, '933563129e564b19a115bedd57b7406a');
    return { status: 200, data: JSON.stringify({ token: 't', session_id: 's' }) };
  });
  assert.equal(token.token, 't');
});
