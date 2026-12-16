import test from 'node:test';
import assert from 'node:assert/strict';
import { choiceAt, createWorkflowSession, hasWorkflow, WORKFLOW_PACKAGES } from '../src/workflows/shell.js';

const IG = 'com.instagram.android';
const DV = 'com.deliveroo.orderapp';

function fakePlugin() {
  const calls = [];
  return {
    calls,
    addListener: async () => ({ remove: async () => {} }),
    select: async (args) => { calls.push(['select', args]); return { selected: true }; },
  };
}

function fakeInstagram(initial = ['ig:like', 'ig:next']) {
  let choices = initial; const listeners = new Set(); const log = [];
  const emit = (type) => listeners.forEach((l) => l({ type }));
  return {
    log,
    set(next, type = 'view') { choices = next; emit(type); },
    getStatus: () => ({ choices }),
    subscribe(l) { listeners.add(l); return () => listeners.delete(l); },
    async start() { log.push('start'); emit('view'); return { status: 'running' }; },
    async stop() { log.push('stop'); choices = []; emit('stopped'); },
    async scroll(d) { log.push(`scroll:${d}`); return { status: 'ok' }; },
    async confirmDeliberate() { log.push('deliberate'); return { status: 'ok' }; },
  };
}

function fakeDeliveroo() {
  let tiles = []; const listeners = new Set(); const log = [];
  const emit = (type) => listeners.forEach((l) => l({ type }));
  return {
    log,
    get state() { return { tiles }; },
    subscribe(l) { listeners.add(l); return () => listeners.delete(l); },
    async start() { log.push('start'); return { status: 'running' }; },
    async openChoices() { log.push('open'); tiles = [{ id: 'dv-add', label: 'Add' }]; emit('view'); },
    async closeChoices() { log.push('close'); tiles = []; emit('view'); },
    async scroll(d) { log.push(`scroll:${d}`); return { status: 'ok' }; },
    async stop() { log.push('stop'); tiles = []; emit('stopped'); },
  };
}

test('only the two approved apps have a workflow', () => {
  assert.deepEqual([...WORKFLOW_PACKAGES].sort(), [DV, IG].sort());
  assert.equal(hasWorkflow(IG), true);
  assert.equal(hasWorkflow('com.example.other'), false);
  assert.equal(hasWorkflow('constructor'), false);
  assert.equal(createWorkflowSession('com.example.other', fakePlugin()), null);
});

test('choiceAt never reports more than four tiles and lets scroll zones win', () => {
  assert.equal(choiceAt(0.1, 0.5, ['a', 'b', 'c', 'd', 'e']), null);
  assert.equal(choiceAt(0.1, 0.4, []), null);
  assert.equal(choiceAt(0.1, 0.4, ['a', 'b', 'c', 'd']), 'a');
  assert.equal(choiceAt(0.9, 0.9, ['a', 'b', 'c', 'd']), 'd', 'the edge scroll zones only cover x 0.25-0.75');
  assert.equal(choiceAt(0.5, 0.05, ['a', 'b']), null, 'top centre scrolls, it never selects');
  assert.equal(choiceAt(0.5, 0.95, ['a', 'b']), null, 'bottom centre scrolls, it never selects');
});

test('instagram session mirrors the controller choices and selects through the overlay', async () => {
  const plugin = fakePlugin(); const ig = fakeInstagram();
  const session = createWorkflowSession(IG, plugin, { factories: { [IG]: () => ig } });
  await session.start();
  assert.deepEqual(session.choiceIds(), ['ig:like', 'ig:next']);
  await session.select('ig:like');
  assert.deepEqual(plugin.calls, [['select', { id: 'ig:like', expectedPackage: IG }]]);
  assert.deepEqual(ig.log.filter((l) => l === 'deliberate'), [], 'a normal choice is never deliberate');
  assert.equal((await session.select('ig:unknown')).status, 'stale');
  assert.equal(plugin.calls.length, 1);
});

test('only the Instagram Send tile takes the deliberate path, and only while it is offered', async () => {
  const plugin = fakePlugin(); const ig = fakeInstagram();
  const session = createWorkflowSession(IG, plugin, { factories: { [IG]: () => ig } });
  await session.start();
  assert.equal((await session.select('ig:send')).status, 'stale');
  ig.set(['ig:send', 'ig:cancel']);
  await session.select('ig:send');
  assert.deepEqual(ig.log.filter((l) => l === 'deliberate'), ['deliberate']);
  assert.equal(plugin.calls.length, 0, 'Send is not routed through the plain overlay select');
});

test('deliveroo opens choices on start and wraps scrolling in close and reopen', async () => {
  const plugin = fakePlugin(); const dv = fakeDeliveroo();
  const session = createWorkflowSession(DV, plugin, { factories: { [DV]: () => dv } });
  await session.start();
  assert.deepEqual(session.choiceIds(), ['dv-add']);
  dv.log.length = 0;
  await session.scroll('down');
  assert.deepEqual(dv.log, ['close', 'scroll:down', 'open']);
  assert.deepEqual(session.choiceIds(), ['dv-add']);
});

test('a stopped session offers nothing, selects nothing and cannot restart', async () => {
  const plugin = fakePlugin(); const ig = fakeInstagram();
  const session = createWorkflowSession(IG, plugin, { factories: { [IG]: () => ig } });
  await session.start();
  await session.stop();
  assert.deepEqual(session.choiceIds(), []);
  assert.equal(session.stopped, true);
  assert.equal((await session.select('ig:like')).status, 'stale');
  assert.equal((await session.start()).status, 'stopped');
  assert.equal(plugin.calls.length, 0);
});

test('a controller that stops itself clears the choices', async () => {
  const ig = fakeInstagram(); const seen = [];
  const session = createWorkflowSession(IG, fakePlugin(), { factories: { [IG]: () => ig } });
  session.onChange(({ choices }) => seen.push(choices.length));
  await session.start();
  ig.set([], 'stopped');
  assert.equal(session.stopped, true);
  assert.deepEqual(session.choiceIds(), []);
  assert.equal(seen.at(-1), 0);
});
