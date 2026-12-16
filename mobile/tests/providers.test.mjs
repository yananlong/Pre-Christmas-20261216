import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingProviderMessage, modalChatUrl, providerReady, resolveProvider } from '../src/providers.js';

const modal = {
  modalKey: 'wk-test.ws-test',
  modalUrl: 'https://eyenav.us-west.modal.direct/v1',
  modalModel: 'example-model',
};

test('modal URLs only become https chat completions', () => {
  assert.equal(modalChatUrl('https://eyenav.us-west.modal.direct/v1'), 'https://eyenav.us-west.modal.direct/v1/chat/completions');
  assert.equal(modalChatUrl('http://eyenav.modal.direct'), '');
  assert.equal(modalChatUrl('https://wk-test.ws-test@eyenav.modal.direct'), '');
});

test('a Modal API key replaces the vision model even when that key is present', () => {
  const s = { provider: 'h', key: 'h-key', model: 'custom-model', ...modal };
  const p = resolveProvider(s);
  assert.equal(p.kind, 'modal');
  assert.equal(p.key, 'wk-test.ws-test');
  assert.equal(p.model, 'example-model');
  assert.equal(p.url, 'https://eyenav.us-west.modal.direct/v1/chat/completions');
  assert.equal(p.thinking, false);
  assert.equal(providerReady(s), true);
});

test('the vision model is used only when the Modal key is empty', () => {
  const s = { provider: 'h', key: 'h-key', model: '', modalKey: '  ', modalUrl: modal.modalUrl, modalModel: modal.modalModel };
  const p = resolveProvider(s);
  assert.equal(p.kind, 'h');
  assert.equal(p.key, 'h-key');
  assert.equal(p.model, 'holo3-1-35b-a3b');
  assert.equal(p.thinking, true);
  assert.equal(providerReady(s), true);
});

test('selecting Modal uses the Modal key even if a vision model key is filled in', () => {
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
