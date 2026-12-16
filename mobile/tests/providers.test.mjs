import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingProviderMessage, modalChatUrl, providerReady, resolveProvider } from '../src/providers.js';

const modal = {
  modalKey: 'wk-test.ws-test',
  modalUrl: 'https://glance.us-west.modal.direct/v1',
  modalModel: 'example-model',
};

test('modal URLs only become https chat completions', () => {
  assert.equal(modalChatUrl('https://glance.us-west.modal.direct/v1'), 'https://glance.us-west.modal.direct/v1/chat/completions');
  assert.equal(modalChatUrl('http://glance.modal.direct'), '');
  assert.equal(modalChatUrl('https://wk-test.ws-test@glance.modal.direct'), '');
});

test('a Modal API key replaces legacy provider even when that key is present', () => {
  const s = { provider: 'h', key: 'h-key', model: 'legacy-model-3', ...modal };
  const p = resolveProvider(s);
  assert.equal(p.kind, 'modal');
  assert.equal(p.key, 'wk-test.ws-test');
  assert.equal(p.model, 'example-model');
  assert.equal(p.url, 'https://glance.us-west.modal.direct/v1/chat/completions');
  assert.equal(p.thinking, false);
  assert.equal(providerReady(s), true);
});

test('legacy provider is used only when the Modal key is empty', () => {
  const s = { provider: 'h', key: 'h-key', model: '', modalKey: '  ', modalUrl: modal.modalUrl, modalModel: modal.modalModel };
  const p = resolveProvider(s);
  assert.equal(p.kind, 'h');
  assert.equal(p.key, 'h-key');
  assert.equal(p.model, 'legacy-model-1');
  assert.equal(p.thinking, true);
  assert.equal(providerReady(s), true);
});

test('selecting Modal uses the Modal key even if an legacy provider key is filled in', () => {
  const p = resolveProvider({ provider: 'modal', key: 'h-key', ...modal });
  assert.equal(p.kind, 'modal');
  assert.equal(p.key, 'wk-test.ws-test');
});

test('OpenRouter is unchanged and does not fall through to Modal', () => {
  const s = { provider: 'openrouter', key: '', model: '', ...modal };
  assert.equal(resolveProvider(s).kind, 'openrouter');
  assert.equal(providerReady(s), false);
  assert.match(missingProviderMessage(s), /OpenRouter/);
});

test('an incomplete Modal selection is not ready', () => {
  const s = { provider: 'modal', modalKey: 'wk-test.ws-test', modalUrl: 'http://insecure.example', modalModel: 'm' };
  assert.equal(providerReady(s), false);
  assert.match(missingProviderMessage(s), /Modal API key/);
});
