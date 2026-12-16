import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CHOICES, createCapabilities, findNodes, tileAt, tileIds, validateChoices, validateDirection, validateNodeAction,
} from '../src/workflows/capabilities.js';

function fakePlugin(overrides = {}) {
  const calls = [];
  const listeners = new Map();
  const record = (name, result) => async (args) => { calls.push([name, args]); return typeof result === 'function' ? result(args) : result; };
  const plugin = {
    calls,
    emit: (event, data) => (listeners.get(event) ?? []).forEach((handler) => handler(data)),
    listenerCount: () => [...listeners.values()].reduce((sum, list) => sum + list.length, 0),
    getForegroundSnapshot: record('getForegroundSnapshot', { status: 'ok', reason: 'none', packageName: 'com.instagram.android', snapshotId: 's1', nodes: [{ id: 's1n0', viewId: 'a:id/like', text: 'Like', description: '', clickable: true, scrollable: false }] }),
    performNodeAction: record('performNodeAction', { status: 'ok', reason: 'none' }),
    scroll: record('scroll', { status: 'ok', reason: 'none' }),
    back: record('back', { status: 'ok', reason: 'none' }),
    setChoices: record('setChoices', { status: 'ok', reason: 'none', count: 2 }),
    clearChoices: record('clearChoices', { status: 'ok', reason: 'none', count: 0 }),
    async addListener(event, handler) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(handler);
      return { remove: async () => { listeners.set(event, listeners.get(event).filter((h) => h !== handler)); } };
    },
    ...overrides,
  };
  return plugin;
}

test('at most four choices are accepted and never silently trimmed', () => {
  assert.equal(MAX_CHOICES, 4);
  assert.deepEqual(validateChoices([{ id: 'a', label: '  One  ' }, { id: 'b:2', label: 'Two' }]), [{ id: 'a', label: 'One' }, { id: 'b:2', label: 'Two' }]);
  assert.deepEqual(validateChoices([]), []);
  assert.throws(() => validateChoices(['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, label: id }))), RangeError);
  assert.equal(validateChoices(['a', 'b', 'c', 'd'].map((id) => ({ id, label: id }))).length, 4);
});

test('choices cannot reuse Glance control ids, repeat ids, or lack a label', () => {
  for (const id of ['back', 'Back', 'STOP', 'pause', 'head', 'up', 'down', 'approve', 'decline', 'answer:yes', 'task:x', 'scroll_up']) {
    assert.throws(() => validateChoices([{ id, label: 'x' }]), TypeError, id);
  }
  assert.throws(() => validateChoices([{ id: 'a', label: 'x' }, { id: 'A', label: 'y' }]), TypeError);
  assert.throws(() => validateChoices([{ id: 'a b', label: 'x' }]), TypeError);
  assert.throws(() => validateChoices([{ id: 'a', label: ' \n ' }]), TypeError);
  assert.throws(() => validateChoices([{ id: 7, label: 'x' }]), TypeError);
  assert.throws(() => validateChoices(null), TypeError);
  assert.equal(validateChoices([{ id: 'a', label: 'x'.repeat(200) }])[0].label.length, 60);
});

test('node actions and scroll directions are restricted to the small supported set', () => {
  assert.deepEqual(validateNodeAction({ id: 's7n12', action: 'click' }), { id: 's7n12', action: 'click' });
  for (const bad of [{ id: 'n12', action: 'click' }, { id: 's7n12', action: 'long_click' }, { id: 's7n12', action: 'set_text' }, { id: 's7n12 ', action: 'click' }, {}, undefined]) {
    assert.throws(() => validateNodeAction(bad), TypeError);
  }
  assert.equal(validateDirection('up'), 'up');
  assert.throws(() => validateDirection('left'), TypeError);
});

test('invalid requests never reach the native plugin', async () => {
  const plugin = fakePlugin();
  const caps = createCapabilities(plugin);
  await assert.rejects(caps.performNodeAction({ id: 'bogus', action: 'click' }), TypeError);
  await assert.rejects(caps.scroll('sideways'), TypeError);
  await assert.rejects(caps.setChoices(Array.from({ length: 5 }, (_, i) => ({ id: `c${i}`, label: 'x' }))), RangeError);
  assert.equal(plugin.calls.length, 0);
});

test('the package seen in a snapshot guards later actions and is forgotten when the app goes', async () => {
  const plugin = fakePlugin();
  const caps = createCapabilities(plugin);
  assert.equal(caps.packageName, null);
  const snapshot = await caps.getForegroundSnapshot();
  assert.equal(snapshot.nodes.length, 1);
  assert.equal(caps.packageName, 'com.instagram.android');
  await caps.performNodeAction({ id: 's1n0', action: 'click' });
  await caps.scroll('down');
  assert.deepEqual(plugin.calls.map(([name, args]) => [name, args.expectedPackage]), [
    ['getForegroundSnapshot', undefined], ['performNodeAction', 'com.instagram.android'], ['scroll', 'com.instagram.android']]);
  plugin.performNodeAction = async () => ({ status: 'blocked', reason: 'foreground_mismatch' });
  assert.equal((await caps.performNodeAction({ id: 's1n0', action: 'click' })).reason, 'foreground_mismatch');
  assert.equal(caps.packageName, null);
});

test('a refused snapshot has no nodes even if the plugin returned some', async () => {
  const plugin = fakePlugin({ getForegroundSnapshot: async () => ({ status: 'blocked', reason: 'not_approved', nodes: [{ id: 'x' }] }) });
  const snapshot = await createCapabilities(plugin).getForegroundSnapshot();
  assert.deepEqual(snapshot.nodes, []);
  assert.equal(snapshot.status, 'blocked');
  assert.equal(snapshot.reason, 'not_approved');
  const missing = await createCapabilities(fakePlugin({ getForegroundSnapshot: async () => null })).getForegroundSnapshot();
  assert.equal(missing.status, 'blocked');
  assert.deepEqual(missing.nodes, []);
});

test('only confirmed taps on the current choices reach the workflow', async () => {
  const plugin = fakePlugin();
  const caps = createCapabilities(plugin);
  const seen = [];
  const subscription = caps.onChoice((event) => seen.push(event.id));
  plugin.emit('select', { id: 'like', label: 'Like' });
  assert.deepEqual(seen, []);
  await caps.setChoices([{ id: 'like', label: 'Like' }, { id: 'skip', label: 'Skip' }]);
  plugin.emit('select', { id: 'like', label: 'Like', targetPackage: 'com.instagram.android' });
  plugin.emit('select', { id: 'other', label: 'Other' });
  assert.deepEqual(seen, ['like']);
  await subscription.remove();
  assert.equal(plugin.listenerCount(), 0);
});

test('an app switch resets known package and choices and tells the workflow', async () => {
  const plugin = fakePlugin();
  const caps = createCapabilities(plugin);
  const resets = [];
  const seen = [];
  caps.onReset((event) => resets.push(event.event));
  caps.onChoice((event) => seen.push(event.id));
  await caps.getForegroundSnapshot();
  await caps.setChoices([{ id: 'like', label: 'Like' }]);
  plugin.emit('targetChanged', { toPackage: 'com.other' });
  assert.deepEqual(resets, ['targetChanged']);
  assert.equal(caps.packageName, null);
  plugin.emit('select', { id: 'like', label: 'Like' });
  assert.deepEqual(seen, []);
  for (const event of ['targetUnverified', 'targetDeclined', 'dismiss']) plugin.emit(event, {});
  assert.deepEqual(resets, ['targetChanged', 'targetUnverified', 'targetDeclined', 'dismiss']);
});

test('findNodes filters by id, text, and capability', () => {
  const snapshot = { nodes: [
    { id: 's1n0', viewId: 'a:id/like', text: 'Like', description: '', clickable: true, scrollable: false },
    { id: 's1n1', viewId: 'a:id/feed', text: '', description: 'Main feed', clickable: false, scrollable: true },
  ] };
  assert.deepEqual(findNodes(snapshot, { clickable: true }).map((n) => n.id), ['s1n0']);
  assert.deepEqual(findNodes(snapshot, { textIncludes: 'MAIN' }).map((n) => n.id), ['s1n1']);
  assert.deepEqual(findNodes(snapshot, { viewIdIncludes: 'like', clickable: true }).map((n) => n.id), ['s1n0']);
  assert.deepEqual(findNodes(snapshot, { viewId: 'a:id/like', scrollable: true }), []);
  assert.deepEqual(findNodes(undefined, {}), []);
});

test('gaze points map onto the fixed 2x2 overlay quadrants in drawing order', () => {
  const ids = tileIds([{ id: 'like', label: 'Like' }, { id: 'skip', label: 'Skip' }, { id: 'more', label: 'More' }]);
  assert.deepEqual(ids, ['like', 'skip', 'more']);
  assert.equal(tileAt(0.2, 0.1, ids), 'like');
  assert.equal(tileAt(0.8, 0.1, ids), 'skip');
  assert.equal(tileAt(0.2, 0.9, ids), 'more');
  assert.equal(tileAt(0.8, 0.9, ids), null);
  assert.deepEqual(tileIds([]), ['up', 'back', 'down', 'controls']);
  const two = ['yes', 'no'];
  assert.equal(tileAt(0.2, 0.2, two), 'yes', 'a tile keeps its quadrant whatever the count');
  assert.equal(tileAt(0.8, 0.2, two), 'no');
  assert.equal(tileAt(0.2, 0.8, two), null, 'empty quadrants select nothing');
  const four = tileIds([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]);
  assert.equal(four.length, 4, 'no extra Pause/Stop tiles beyond four choices');
  assert.equal(tileAt(0.5, 0.5, []), null);
});
