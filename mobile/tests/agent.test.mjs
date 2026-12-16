import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { httpsUrl, pageScript, runAgent } from '../src/agent.js';

const call = (name, args = {}) => ({ content: '', tool_calls: [{ id: 'call-1', type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
const screenshot = { url: 'https://example.com/', image: 'data:image/jpeg;base64,AA==' };
const options = (extra = {}) => ({ task: 'Find something', browser: { snapshot: async () => screenshot }, signal: new AbortController().signal, confirm: async () => true, ask: async () => 'Yes', ...extra });

test('addresses must be HTTPS and contain no embedded credentials', () => {
  assert.equal(httpsUrl('example.org/a'), 'https://example.org/a');
  for (const address of ['http://example.org', 'https://user:pass@example.org', 'javascript:alert(1)']) assert.throws(() => httpsUrl(address));
});

test('refusing a proposed click stops the run without executing it', async () => {
  let actions = 0;
  const result = await runAgent(options({ browser: { snapshot: async () => screenshot, evaluate: async () => { actions++; } }, chat: async () => call('click', { x: 500, y: 500, element: 'send' }), confirm: async () => false }));
  assert.equal(result, 'Stopped at your request.');
  assert.equal(actions, 0);
});

test('cancelling while a model request is in flight prevents the returned action', async () => {
  let actions = 0;
  const controller = new AbortController();
  const result = runAgent(options({ signal: controller.signal, browser: { snapshot: async () => screenshot, evaluate: async () => { actions++; } }, chat: async () => { controller.abort(); return call('click', { x: 500, y: 500, element: 'send' }); } }));
  await assert.rejects(result, { name: 'AbortError' });
  assert.equal(actions, 0);
});

test('approved actions are tied to the observed URL; old screenshots are removed', async () => {
  const seen = [];
  const browser = { snapshot: async () => screenshot, evaluate: async (input) => { seen.push(input); return { result: { ok: true, message: 'Clicked' } }; } };
  let iteration = 0, secondMessages;
  const result = await runAgent(options({ browser, chat: async (messages) => {
    iteration++;
    if (iteration === 1) return call('click', { x: 400, y: 600, element: 'a result' });
    secondMessages = structuredClone(messages);
    return call('answer', { content: 'Done.' });
  } }));
  assert.equal(result, 'Done.');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].expectedUrl, screenshot.url);
  assert.equal(secondMessages.flatMap((m) => Array.isArray(m.content) ? m.content : []).filter((c) => c.type === 'image_url').length, 1);
});

test('a changed page rejects an action and the agent does not claim success', async () => {
  const browser = { snapshot: async () => screenshot, evaluate: async () => { throw new Error('Page changed; start again'); } };
  await assert.rejects(runAgent(options({ browser, chat: async () => call('click', { x: 400, y: 600, element: 'result' }) })), /Page changed/);
});

test('rejects out-of-range coordinates and generated code blocks sensitive fields', () => {
  assert.throws(() => pageScript('click', { x: -1, y: 0 }), /Invalid screen position/);
  const field = { type: 'password', name: '', id: '', autocomplete: '', placeholder: '', getAttribute: () => '', closest() { return this; } };
  const result = vm.runInNewContext(pageScript('type_text', { x: 500, y: 500, text: 'secret' }), { innerWidth: 300, innerHeight: 200, document: { elementFromPoint: () => field } });
  assert.equal(result.ok, false);
  assert.match(result.message, /Sensitive/);
});

test('rejects a response containing multiple actions', async () => {
  const multi = call('click', { x: 1, y: 1, element: 'x' });
  multi.tool_calls.push({ ...multi.tool_calls[0], id: 'other' });
  await assert.rejects(runAgent(options({ chat: async () => multi })), /exactly one/);
});
