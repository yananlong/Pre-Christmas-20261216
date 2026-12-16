import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCapabilities, MAX_CHOICES } from '../src/workflows/capabilities.js';
import {
  adaptNode, adaptNodes, CANCEL_CHOICE_ID, CONFIRM_CHOICE_ID, createDeliverooNativeAdapter, createDeliverooNativeWorkflow,
  DEFAULT_SNAPSHOT_MAX_AGE_MS, DELIVEROO_CHOICE_PREFIX, DELIVEROO_PACKAGE, OFFERABLE_CHOICE_IDS, stableNodeId, STOP_REASONS,
  toWorkflowResult,
} from '../src/workflows/deliveroo/native.js';
import { DELIVEROO_PACKAGE_NAME } from '../src/workflows/deliveroo/index.js';

const INSTAGRAM = 'com.instagram.android';

// --- Native-shaped screens (what getForegroundSnapshot() returns; `description`, class-name roles). ---
const box = (top) => ({ left: 0, top, right: 1000, bottom: top + 90 });
const node = (text, extra = {}) => ({
  role: 'TextView', text, description: '', viewId: '', bounds: box(0), clickable: false, scrollable: false, editable: false, enabled: true, ...extra,
});
const button = (text, extra = {}) => node(text, { role: 'Button', clickable: true, ...extra });
const withBounds = (list) => list.map((n, i) => (n.bounds.top === 0 && n.bounds.bottom === 90 ? { ...n, bounds: box(i * 100) } : n));

const RESTAURANTS = withBounds([
  button('Pizza Place, 25-35 min'), button('', { description: 'Noodle Bar, 15-25 min' }), button('Burger Joint, 30 min'),
  button('Sushi Spot, 20-30 min'), button('Curry House, 40 min'), button('View basket'),
]);
const MENU = [
  button('Margherita £9.50', { bounds: { left: 0, top: 0, right: 1000, bottom: 200 } }),
  button('Add', { bounds: { left: 800, top: 100, right: 990, bottom: 190 } }),
  button('Calzone £11.00', { bounds: { left: 0, top: 300, right: 1000, bottom: 500 } }),
  button('Tiramisu £5.00 sold out', { bounds: box(600) }),
  button('View basket', { bounds: box(800) }), button('Back', { bounds: box(900) }),
];
const ITEM = withBounds([
  node('Calzone'), button('Regular', { role: 'RadioButton' }), button('Large', { role: 'RadioButton' }),
  button('Add 1 to basket £11.00'), button('Back'), button('View basket'),
]);
const BASKET = [
  node('Basket', { bounds: box(0) }),
  node('1 x Calzone', { bounds: { left: 0, top: 100, right: 1000, bottom: 300 } }),
  button('Remove Calzone', { bounds: { left: 800, top: 110, right: 990, bottom: 290 } }),
  button('Go to checkout', { bounds: box(400) }), button('Back', { bounds: box(500) }),
];
const CHECKOUT = withBounds([
  node('Delivery address: 1 Main St'), node('Total £11.00'), node('Arrives in 25 min'),
  button('Change address'), button('Place order £11.00'), button('', { description: 'Pay with Apple Pay' }), button('Back'),
]);
const UNKNOWN = [button('Back', { bounds: box(0) })];
const ALL_SCREENS = { RESTAURANTS, MENU, ITEM, BASKET, CHECKOUT, UNKNOWN };

// --- A fake Capabilities object with the same surface and result shapes as createCapabilities(). ---
function fakeCaps({ pkg = DELIVEROO_PACKAGE, screen = RESTAURANTS } = {}) {
  const f = {
    pkg, screen, seq: 0, calls: [], _packageName: null, after: null,
    snapshotResult: null, actionResult: null, setChoicesResult: null, scrollResult: null, backResult: null,
    handlers: { choice: [], reset: [] }, removed: 0, active: 0, maxActive: 0, gate: null,
  };
  const track = async (name, args, body) => {
    f.calls.push([name, args]);
    f.active += 1; f.maxActive = Math.max(f.maxActive, f.active);
    try {
      if (f.gate && f.gate.name === name) await f.gate.promise;
      return await body();
    } finally { f.active -= 1; }
  };
  const gone = (result) => { if (result && STOP_REASONS.includes(result.reason)) f.packageName = null; return result; };
  const ok = { status: 'ok', reason: 'none' };
  Object.defineProperty(f, 'packageName', { get: () => f._packageName, set: (value) => { f._packageName = value; }, enumerable: true });
  Object.assign(f, {
    getForegroundSnapshot: () => track('snapshot', undefined, async () => {
      if (f.snapshotResult instanceof Error) throw f.snapshotResult;
      if (f.snapshotResult) return gone({ nodes: [], ...f.snapshotResult });
      f.seq += 1;
      f.packageName = f.pkg;
      return { status: 'ok', reason: 'none', packageName: f.pkg, snapshotId: `s${f.seq}`, takenAt: 1, maxAgeMs: 30_000, truncated: false,
        screen: { width: 1080, height: 2400 }, nodes: f.screen.map((n, i) => ({ ...n, id: `s${f.seq}n${i}` })) };
    }),
    performNodeAction: (request) => track('click', request, async () => {
      if (f.actionResult instanceof Error) throw f.actionResult;
      const result = f.actionResult ?? ok;
      if (result.status === 'ok' && f.after) { f.screen = f.after; f.after = null; }
      return gone(result);
    }),
    scroll: (direction) => track('scroll', direction, async () => gone(f.scrollResult ?? ok)),
    back: () => track('back', undefined, async () => gone(f.backResult ?? ok)),
    setChoices: (choices) => track('setChoices', choices, async () => {
      if (f.setChoicesResult instanceof Error) throw f.setChoicesResult;
      return gone(f.setChoicesResult ?? { ...ok, count: choices.length });
    }),
    clearChoices: () => track('clearChoices', undefined, async () => ok),
    onChoice(handler) { f.handlers.choice.push(handler); return { remove: async () => { f.removed += 1; f.handlers.choice = f.handlers.choice.filter((h) => h !== handler); } }; },
    onReset(handler) { f.handlers.reset.push(handler); return { remove: async () => { f.removed += 1; f.handlers.reset = f.handlers.reset.filter((h) => h !== handler); } }; },
    // Test helpers (not part of the Capabilities surface):
    choose(id, extra = {}) { for (const handler of [...f.handlers.choice]) handler({ id, label: id, targetPackage: DELIVEROO_PACKAGE, ...extra }); },
    reset(event) { for (const handler of [...f.handlers.reset]) handler({ event }); },
    named: (name) => f.calls.filter(([n]) => n === name).map(([, args]) => args),
  });
  return f;
}

const idle = async () => { for (let i = 0; i < 12; i += 1) await new Promise((resolve) => setImmediate(resolve)); };

function setup(opts = {}, ctlOptions = {}) {
  const caps = fakeCaps(opts);
  const clock = { t: 100_000 };
  const ctl = createDeliverooNativeWorkflow(caps, { now: () => clock.t, ...ctlOptions });
  const events = [];
  ctl.subscribe((event) => events.push(event));
  return { caps, ctl, clock, events };
}
const lastTiles = (caps) => caps.named('setChoices').at(-1);
const tileIdsOf = (caps) => lastTiles(caps).map((tile) => tile.id);
// The 'ok' result is the open-choices bookkeeping event; these are the results of actions.
const results = (events) => events.filter((e) => e.type === 'result' && e.result.status !== 'ok').map((e) => e.result);

// ---------------------------------------------------------------------------------------------

test('exports the Deliveroo package, the prefix and the allow-list', () => {
  assert.equal(DELIVEROO_PACKAGE, 'com.deliveroo.orderapp');
  assert.equal(DELIVEROO_PACKAGE, DELIVEROO_PACKAGE_NAME);
  assert.equal(DEFAULT_SNAPSHOT_MAX_AGE_MS, 30_000);
  assert.equal(DELIVEROO_CHOICE_PREFIX, 'dv-');
  for (const id of OFFERABLE_CHOICE_IDS) assert.doesNotMatch(id, /place|pay|address|order-now|checkout-confirm/i, id);
  assert.ok(OFFERABLE_CHOICE_IDS.includes('remove-item'));
  assert.throws(() => createDeliverooNativeWorkflow({}), TypeError);
  assert.throws(() => createDeliverooNativeWorkflow(null), TypeError);
  assert.throws(() => createDeliverooNativeAdapter(null), TypeError);
});

test('native results map onto the workflow result shape', () => {
  assert.deepEqual(toWorkflowResult({ status: 'ok', reason: 'none' }), { status: 'sent', code: 'none' });
  for (const [raw, status, code] of [
    [{ status: 'blocked', reason: 'foreground_mismatch' }, 'blocked', 'foreground_mismatch'],
    [{ status: 'blocked', reason: 'not_approved' }, 'blocked', 'not_approved'],
    [{ status: 'stale', reason: 'node_changed' }, 'stale', 'node_changed'],
    [{ status: 'stale', reason: 'snapshot_stale' }, 'stale', 'snapshot_stale'],
    [{ status: 'blocked', reason: 'snapshot_stale' }, 'stale', 'snapshot_stale'],
    [{ status: 'blocked', reason: 'node_not_found' }, 'stale', 'node_not_found'],
    [{ status: 'unsupported', reason: 'action_not_supported' }, 'unsupported', 'action_not_supported'],
    [{ status: 'error', reason: 'dispatch_failed' }, 'error', 'dispatch_failed'],
    [{ status: 'weird', reason: 'none' }, 'error', 'none'],
    [{ status: 'sent' }, 'error', 'none'], // a workflow-only status is not a native success
    [null, 'error', 'dispatch_failed'],
    [undefined, 'error', 'dispatch_failed'],
    ['ok', 'error', 'dispatch_failed'],
  ]) {
    const mapped = toWorkflowResult(raw);
    assert.equal(mapped.status, status, JSON.stringify(raw));
    assert.equal(mapped.code, code, JSON.stringify(raw));
    assert.ok(typeof mapped.reason === 'string' && mapped.reason.length > 0);
  }
});

test('node adaptation: description becomes contentDescription, roles map, editable fields are dropped, ids are stable', () => {
  const radio = adaptNode({ id: 's1n3', role: 'RadioButton', text: 'Large', description: 'Size large', viewId: 'x:id/r', clickable: true, enabled: false, bounds: box(0) });
  assert.equal(radio.contentDescription, 'Size large');
  assert.equal(radio.role, 'radio');
  assert.equal(radio.className, 'RadioButton');
  assert.equal(radio.enabled, false);
  assert.equal(adaptNode({ id: 'a', role: 'CheckBox' }).role, 'checkbox');
  assert.equal(adaptNode({ id: 'a', role: 'Button' }).role, 'Button');

  const first = adaptNodes([button('A', { id: 's1n0' }), node('secret', { id: 's1n1', editable: true }), button('A', { id: 's1n2' })]);
  assert.equal(first.nodes.length, 2, 'editable node dropped');
  assert.notEqual(first.nodes[0].id, first.nodes[1].id, 'identical nodes still get unique ids');
  const second = adaptNodes([button('A', { id: 's9n4' })]);
  assert.equal(second.nodes[0].id, first.nodes[0].id, 'ids do not depend on the native snapshot counter');
  assert.equal(second.index.get(second.nodes[0].id).nativeId, 's9n4');
  assert.notEqual(stableNodeId(button('A')), stableNodeId(button('A', { bounds: box(500) })), 'a moved node is a different node');
});

test('start with a Deliveroo screen: browsing shows no tiles; opening choices shows at most four prefixed tiles', async () => {
  const { caps, ctl, events } = setup();
  const started = await ctl.start();
  assert.equal(started.status, 'running');
  assert.equal(started.view.active, true);
  assert.equal(started.view.screen, 'restaurants');
  assert.equal(caps.named('setChoices').length, 0, 'gaze browsing mode shows no tiles');
  assert.equal(caps.handlers.choice.length, 1);
  assert.equal(caps.handlers.reset.length, 1);

  const opened = await ctl.openChoices();
  assert.equal(opened.status, 'ok');
  assert.deepEqual(lastTiles(caps), [
    { id: 'dv-open-restaurant', label: 'Open Pizza Place, 25-35 min' },
    { id: 'dv-open-basket', label: 'Basket' },
    { id: 'dv-back', label: 'Back' },
  ]);
  assert.equal(ctl.state.mode, 'choices');
  assert.deepEqual(ctl.state.tiles.map((t) => t.id), ['dv-open-restaurant', 'dv-open-basket', 'dv-back']);
  assert.ok(events.some((e) => e.type === 'view' && e.view.screen === 'restaurants'));

  await ctl.closeChoices();
  assert.equal(caps.named('clearChoices').length, 1);
  assert.equal(ctl.state.mode, 'browsing');
  assert.deepEqual(ctl.state.tiles, []);
  await ctl.stop();
});

test('a confirmed tile clicks the right node with action click, then refreshes the tiles for the new screen', async () => {
  const { caps, ctl, events } = setup();
  await ctl.start();
  await ctl.openChoices();
  caps.after = MENU;
  caps.choose('dv-open-restaurant');
  await idle();

  const clicks = caps.named('click');
  assert.equal(clicks.length, 1);
  assert.deepEqual(Object.keys(clicks[0]).sort(), ['action', 'id']);
  assert.equal(clicks[0].action, 'click');
  assert.match(clicks[0].id, /^s\d+n0$/, 'a native id from the latest snapshot, never the adapter-stable id');
  assert.deepEqual(results(events).map((r) => r.status), ['sent']);
  assert.deepEqual(tileIdsOf(caps), ['dv-open-item', 'dv-quick-add', 'dv-open-basket', 'dv-back']);
  await ctl.stop();
});

test('the click id is the one from the snapshot taken just before the click, not an older one', async () => {
  const { caps, ctl } = setup();
  await ctl.start();
  await ctl.openChoices();
  const before = caps.seq;
  caps.choose('dv-open-restaurant');
  await idle();
  assert.equal(caps.named('click')[0].id, `s${before + 1}n0`);
  await ctl.stop();
});

test('description-only labels (empty text) are used for restaurants', async () => {
  const { caps, ctl } = setup();
  await ctl.start();
  await ctl.openChoices();
  await ctl.focus('next');
  assert.equal(lastTiles(caps)[0].label, 'Open Noodle Bar, 15-25 min');
  caps.choose('dv-open-restaurant');
  await idle();
  assert.equal(caps.named('click')[0].id.endsWith('n1'), true);
  await ctl.stop();
});

test('never more than four tiles on any screen, every id prefixed, none from the human-only set', async () => {
  for (const [name, screen] of Object.entries(ALL_SCREENS)) {
    const { caps, ctl } = setup({ screen });
    await ctl.start();
    await ctl.openChoices();
    for (const focus of ['next', 'next', 'prev']) await ctl.focus(focus);
    const payloads = caps.named('setChoices');
    assert.ok(payloads.length >= 1, name);
    for (const tiles of payloads) {
      assert.ok(tiles.length >= 1 && tiles.length <= MAX_CHOICES, `${name}: ${tiles.length}`);
      for (const tile of tiles) {
        assert.ok(tile.id.startsWith(DELIVEROO_CHOICE_PREFIX), tile.id);
        assert.notEqual(tile.id, 'back', 'the bare id back is reserved by the app');
        assert.doesNotMatch(tile.id + tile.label, /place[\s-]?order|pay(ment)?\b|apple pay|change address|scroll/i, `${name}: ${tile.label}`);
      }
    }
    await ctl.stop();
  }
});

test('the controller refuses to show more than four tiles or ids/labels outside the allow-list', async () => {
  const caps = fakeCaps();
  const choice = (id, label = id) => ({ id, label, needsConfirmation: false });
  const view = (choices) => ({ active: true, screen: 'restaurants', choices, scroll: { up: false, down: false }, mode: 'choices' });
  let choices = ['open-restaurant', 'open-item', 'quick-add', 'select-option', 'back'].map((id) => choice(id));
  const fakeWorkflow = () => ({ getView: async () => view(choices), handleEvent: async () => ({ status: 'ok' }), get state() { return { mode: 'choices', pending: null }; } });
  const ctl = createDeliverooNativeWorkflow(caps, { createWorkflow: fakeWorkflow });
  const events = [];
  ctl.subscribe((e) => events.push(e));
  await ctl.start();
  assert.equal(caps.named('setChoices').length, 0, 'five choices are rejected, not trimmed');
  assert.ok(caps.named('clearChoices').length >= 1);
  assert.ok(events.some((e) => e.type === 'error' && /more than 4/.test(e.message)));
  await ctl.stop();

  // Placement, payment and address choices are dropped even if some other workflow produced them.
  choices = [choice('place-order', 'Place order'), choice('pay', 'Pay now'), choice('change-address', 'Change address'),
    choice('open-item', 'Open Tip Jar £3.00'), choice('open-basket', 'Basket'), choice('back', 'Back')];
  const caps2 = fakeCaps();
  const ctl2 = createDeliverooNativeWorkflow(caps2, { createWorkflow: fakeWorkflow });
  await ctl2.start();
  assert.deepEqual(caps2.named('setChoices')[0], [{ id: 'dv-open-basket', label: 'Basket' }, { id: 'dv-back', label: 'Back' }]);
  await ctl2.stop();
});

test('stale native result: reported once, not retried, tiles refreshed from a new look', async () => {
  const { caps, ctl, events } = setup();
  await ctl.start();
  await ctl.openChoices();
  const setsBefore = caps.named('setChoices').length;
  caps.actionResult = { status: 'stale', reason: 'node_changed' };
  caps.choose('dv-open-restaurant');
  await idle();
  assert.equal(caps.named('click').length, 1, 'no automatic retry');
  assert.deepEqual(results(events).map((r) => r.status), ['stale']);
  assert.equal(ctl.state.running, true);
  assert.equal(caps.named('setChoices').length, setsBefore + 1, 'tiles refreshed');
  await ctl.stop();
});

test('stale because the screen changed between offering and clicking never reaches native', async () => {
  const { caps, ctl, events } = setup();
  await ctl.start();
  await ctl.openChoices();
  caps.screen = [RESTAURANTS[2], ...RESTAURANTS.slice(0, 2), ...RESTAURANTS.slice(3)]; // reordered
  caps.choose('dv-open-restaurant');
  await idle();
  assert.equal(caps.named('click').length, 0);
  assert.deepEqual(results(events).map((r) => r.status), ['stale']);
  await ctl.stop();
});

test('blocked foreground_mismatch on a click: stop, clear the tiles, drop the handlers, ignore later events', async () => {
  const { caps, ctl, events } = setup();
  await ctl.start();
  await ctl.openChoices();
  caps.actionResult = { status: 'blocked', reason: 'foreground_mismatch' };
  caps.choose('dv-open-restaurant');
  await idle();
  assert.equal(ctl.state.running, false);
  assert.equal(ctl.state.stopReason, 'foreground_mismatch');
  assert.ok(caps.named('clearChoices').length >= 1);
  assert.equal(caps.removed, 2);
  assert.deepEqual(caps.handlers.choice, []);
  assert.ok(events.some((e) => e.type === 'stopped' && e.reason === 'foreground_mismatch'));
  const callsAfter = caps.calls.length;
  caps.choose('dv-back');
  assert.equal(caps.calls.length, callsAfter, 'nothing happens after the stop');
  for (const op of ['openChoices', 'refresh', 'back', 'closeChoices']) assert.equal((await ctl[op]()).status, 'stopped', op);
  assert.equal((await ctl.scroll('down')).status, 'stopped');
  assert.equal(caps.calls.length, callsAfter, 'stopped controller makes no native calls');
});

test('every stop reason from native (not approved, accessibility off, package not allowed) stops and clears', async () => {
  for (const reason of STOP_REASONS) {
    const { caps, ctl } = setup();
    await ctl.start();
    await ctl.openChoices();
    caps.actionResult = { status: 'blocked', reason };
    caps.choose('dv-open-restaurant');
    await idle();
    assert.equal(ctl.state.stopReason, reason);
    assert.ok(caps.named('clearChoices').length >= 1, reason);
  }
});

test('blocked snapshot at start (not approved, mismatch, accessibility off): stopped, tiles cleared, nothing shown or clicked', async () => {
  for (const reason of ['not_approved', 'foreground_mismatch', 'accessibility_disconnected']) {
    const { caps, ctl } = setup();
    caps.snapshotResult = { status: 'blocked', reason };
    const started = await ctl.start();
    assert.deepEqual(started, { status: 'stopped', reason });
    assert.equal(caps.named('setChoices').length, 0);
    assert.equal(caps.named('click').length, 0);
    assert.ok(caps.named('clearChoices').length >= 1, `${reason}: clearChoices`);
    assert.equal(caps.removed, 2, `${reason}: handlers removed`);
    assert.equal(caps.named('snapshot').length, 1, 'no retry loop');
  }
});

test('other snapshot failures (no window, thrown error, garbage) stop without retrying', async () => {
  for (const snapshotResult of [{ status: 'blocked', reason: 'no_window' }, { status: 'error', reason: 'dispatch_failed' }, new Error('bridge down'), { status: 'ok' }]) {
    const { caps, ctl } = setup();
    caps.snapshotResult = snapshotResult;
    const started = await ctl.start();
    assert.equal(started.status, 'stopped');
    assert.equal(caps.named('snapshot').length, 1);
    assert.equal(caps.named('setChoices').length, 0);
  }
});

test('a foreground that is another app (Instagram) stops the controller and exposes none of its nodes', async () => {
  const { caps, ctl, events } = setup({ pkg: INSTAGRAM });
  const started = await ctl.start();
  assert.deepEqual(started, { status: 'stopped', reason: 'foreground_mismatch' });
  assert.equal(caps.named('setChoices').length, 0);
  assert.equal(caps.named('click').length, 0);
  assert.ok(caps.named('clearChoices').length >= 1);
  assert.ok(events.some((e) => e.type === 'stopped' && e.reason === 'foreground_mismatch'));

  const adapter = createDeliverooNativeAdapter(caps);
  const snap = await adapter.getForegroundSnapshot();
  assert.deepEqual(snap.nodes, []);
  assert.equal(snap.snapshotId, null);
});

test('setChoices refused with foreground_mismatch stops; other setChoices failures only report', async () => {
  const a = setup();
  await a.ctl.start();
  a.caps.setChoicesResult = { status: 'blocked', reason: 'foreground_mismatch' };
  await a.ctl.openChoices();
  assert.equal(a.ctl.state.running, false);
  assert.equal(a.ctl.state.stopReason, 'foreground_mismatch');
  assert.ok(a.caps.named('clearChoices').length >= 1);

  const b = setup();
  await b.ctl.start();
  b.caps.setChoicesResult = new RangeError('At most 4 choices can be shown at a time.');
  await b.ctl.openChoices();
  assert.equal(b.ctl.state.running, true);
  assert.ok(b.events.some((e) => e.type === 'error'));
  assert.deepEqual(b.ctl.state.tiles, []);
  await b.ctl.stop();

  const c = setup();
  await c.ctl.start();
  c.caps.setChoicesResult = { status: 'unsupported', reason: 'action_not_supported' };
  await c.ctl.openChoices();
  assert.equal(c.ctl.state.running, true);
  assert.deepEqual(c.ctl.state.tiles, []);
  await c.ctl.stop();
});

test('unsupported native result is reported, not retried; the tiles are refreshed', async () => {
  const { caps, ctl, events } = setup();
  await ctl.start();
  await ctl.openChoices();
  caps.actionResult = { status: 'unsupported', reason: 'action_not_supported' };
  caps.choose('dv-open-restaurant');
  await idle();
  assert.equal(caps.named('click').length, 1);
  assert.deepEqual(results(events).map((r) => r.status), ['unsupported']);
  assert.equal(ctl.state.running, true);
  assert.equal(ctl.state.mode, 'choices');
  await ctl.stop();
});

test('error results (status error or a thrown error) close the choices and are never retried', async () => {
  for (const actionResult of [{ status: 'error', reason: 'dispatch_failed' }, new TypeError('id must be a node id')]) {
    const { caps, ctl, events } = setup();
    await ctl.start();
    await ctl.openChoices();
    const clears = caps.named('clearChoices').length;
    caps.actionResult = actionResult;
    caps.choose('dv-open-restaurant');
    await idle();
    assert.equal(caps.named('click').length, 1, 'outcome unknown, so no retry');
    assert.deepEqual(results(events).map((r) => r.status), ['error']);
    assert.equal(ctl.state.running, true);
    assert.equal(ctl.state.mode, 'browsing', 'the user must reopen the choices explicitly');
    assert.deepEqual(ctl.state.tiles, []);
    assert.equal(caps.named('clearChoices').length, clears + 1);
    await ctl.stop();
  }
});

test('onReset (app switch, unverified, declined, dismiss) stops, clears and discards state; a new start is fresh', async () => {
  for (const event of ['targetChanged', 'targetUnverified', 'targetDeclined', 'dismiss']) {
    const { caps, ctl, events } = setup();
    await ctl.start();
    await ctl.openChoices();
    assert.equal(ctl.state.mode, 'choices');
    const clears = caps.named('clearChoices').length;
    caps.reset(event);
    await idle();
    assert.equal(ctl.state.running, false);
    assert.equal(ctl.state.stopReason, `reset:${event}`);
    assert.ok(events.some((e) => e.type === 'stopped' && e.reason === `reset:${event}`));
    assert.equal(caps.named('clearChoices').length, clears + 1);
    assert.equal(caps.removed, 2);
    const callsAfter = caps.calls.length;
    caps.choose('dv-open-restaurant');
    await idle();
    assert.equal(caps.calls.length, callsAfter, 'no click from a tile of the old session');

    const restarted = await ctl.start();
    assert.equal(restarted.status, 'running');
    assert.equal(ctl.state.mode, 'browsing', 'workflow state was discarded');
    assert.deepEqual(ctl.state.tiles, []);
    await ctl.stop();
  }
});

test('choice events for tiles that are not shown, or from another app, are ignored or stop', async () => {
  const { caps, ctl } = setup();
  await ctl.start();
  await ctl.openChoices();
  for (const id of ['dv-place-order', 'dv-pay', 'dv-change-address', 'place-order', 'back', 'dv-confirm', 'dv-cancel', 'dv-remove-item', '', undefined, 'answer:yes']) caps.choose(id);
  await idle();
  assert.equal(caps.named('click').length, 0);
  assert.equal(caps.named('back').length, 0);
  assert.equal(ctl.state.running, true);

  caps.choose('dv-open-restaurant', { targetPackage: INSTAGRAM });
  await idle();
  assert.equal(caps.named('click').length, 0, 'a selection that names another app is never acted on');
  assert.equal(ctl.state.stopReason, 'foreground_mismatch');
  assert.ok(caps.named('clearChoices').length >= 1);
});

test('back tile uses native back (not a node click); head tilt needs head motion on and calibrated', async () => {
  const { caps, ctl, clock } = setup();
  await ctl.start();
  await ctl.openChoices();
  caps.choose('dv-back');
  await idle();
  assert.equal(caps.named('back').length, 1);
  assert.equal(caps.named('click').length, 0);

  clock.t += 2000;
  assert.equal((await ctl.headTilt()).status, 'blocked');
  await ctl.setHeadMotion(true);
  assert.equal((await ctl.headTilt()).status, 'blocked', 'not calibrated yet');
  await ctl.headCalibrated();
  clock.t += 2000;
  assert.equal((await ctl.headTilt()).status, 'sent');
  assert.equal(caps.named('back').length, 2);
  await ctl.stop();
});

test('gaze scroll is separate from tiles: native scroll only while browsing, never a tile, never while choices are open', async () => {
  const { caps, ctl, clock } = setup();
  await ctl.start();
  assert.equal((await ctl.scroll('down')).status, 'sent');
  assert.deepEqual(caps.named('scroll'), ['down']);
  assert.equal(caps.named('setChoices').length, 0, 'scrolling shows no tiles');
  assert.equal((await ctl.scroll('up')).status, 'blocked', 'cooldown');
  clock.t += 1000;
  assert.equal((await ctl.scroll('sideways')).status, 'blocked');
  assert.equal((await ctl.scroll('up')).status, 'sent');
  assert.deepEqual(caps.named('scroll'), ['down', 'up']);

  await ctl.openChoices();
  clock.t += 1000;
  assert.equal((await ctl.scroll('down')).status, 'blocked');
  assert.deepEqual(caps.named('scroll'), ['down', 'up'], 'no native scroll while tiles are open');
  for (const tiles of caps.named('setChoices')) for (const tile of tiles) assert.doesNotMatch(tile.id, /scroll|up|down/);
  await ctl.stop();
});

test('scroll when the foreground is not Deliveroo stops and does not scroll', async () => {
  const { caps, ctl } = setup();
  await ctl.start();
  caps.pkg = INSTAGRAM;
  const result = await ctl.scroll('down');
  assert.equal(result.status, 'inactive');
  assert.equal(caps.named('scroll').length, 0);
  assert.equal(ctl.state.running, false);
  assert.ok(caps.named('clearChoices').length >= 1);
});

test('foreground changes to another app between offering a tile and confirming it: no click, stop and clear', async () => {
  const { caps, ctl } = setup();
  await ctl.start();
  await ctl.openChoices();
  caps.pkg = INSTAGRAM;
  caps.choose('dv-open-restaurant');
  await idle();
  assert.equal(caps.named('click').length, 0);
  assert.equal(ctl.state.running, false);
  assert.ok(caps.named('clearChoices').length >= 1);
});

// --- Safety rules: nothing that places an order, pays or changes the address is reachable. ---

test('checkout is a human stop: only Back is offered and no tile can click anything', async () => {
  const { caps, ctl, events } = setup({ screen: CHECKOUT });
  const started = await ctl.start();
  assert.equal(started.view.screen, 'checkout');
  assert.equal(started.view.humanConfirmation.required, true);
  await ctl.openChoices();
  assert.deepEqual(lastTiles(caps), [{ id: 'dv-back', label: 'Back' }]);
  for (const id of ['dv-place-order', 'dv-pay', 'dv-payment', 'dv-change-address', 'dv-confirm', 'dv-open-basket', 'dv-review-checkout', 'dv-add-to-basket']) caps.choose(id);
  await idle();
  assert.equal(caps.named('click').length, 0);
  caps.choose('dv-back');
  await idle();
  assert.equal(caps.named('back').length, 1, 'Back still works, through native back');
  assert.equal(caps.named('click').length, 0);
  assert.ok(events.every((e) => e.type !== 'result' || e.result.status !== 'needs-confirmation'));
  await ctl.stop();
});

test('adapter: every control on a checkout screen (including harmless ones) is refused without a native call', async () => {
  const caps = fakeCaps({ screen: CHECKOUT });
  const adapter = createDeliverooNativeAdapter(caps);
  const snap = await adapter.getForegroundSnapshot();
  for (const n of snap.nodes) {
    const again = await adapter.getForegroundSnapshot();
    const target = again.nodes.find((c) => c.id === n.id);
    const out = await adapter.performNodeAction({ id: target.id, action: 'click', snapshotId: again.snapshotId });
    assert.equal(out.status, 'blocked', `${n.text || n.contentDescription}`);
    assert.equal(out.code, 'human_required');
  }
  assert.equal(caps.named('click').length, 0);
});

test('adapter: place-order, payment, address, card, tip, promo and basket-replacement controls are never clicked, even when named directly', async () => {
  const labels = [
    { text: 'Place order £11.00' }, { text: 'Place your order' }, { text: 'Order now' }, { text: 'Confirm and pay' },
    { text: 'Pay now' }, { text: 'Payment' }, { text: '', description: 'Pay with Apple Pay' }, { text: 'Google Pay' },
    { text: 'Change address' }, { text: '', description: 'Edit delivery address' }, { text: 'Delivery address' }, { text: 'Add new card' },
    { text: 'Add a tip' }, { text: 'Apply promo code' }, { text: 'Voucher' }, { text: 'Start new basket' }, { text: 'Replace your basket' }, { text: 'Clear basket' },
  ];
  for (const label of labels) {
    const caps = fakeCaps({ screen: [button('Pizza Place, 25-35 min', { bounds: box(0) }), button(label.text, { description: label.description ?? '', bounds: box(100) })] });
    const adapter = createDeliverooNativeAdapter(caps);
    const snap = await adapter.getForegroundSnapshot();
    const target = snap.nodes.find((n) => (n.text || n.contentDescription) === (label.text || label.description));
    const out = await adapter.performNodeAction({ id: target.id, action: 'click', snapshotId: snap.snapshotId });
    assert.equal(out.status, 'blocked', JSON.stringify(label));
    assert.equal(caps.named('click').length, 0, JSON.stringify(label));
  }
  // Control: a harmless card on the same kind of screen is clicked.
  const caps = fakeCaps({ screen: [button('Pizza Place, 25-35 min')] });
  const adapter = createDeliverooNativeAdapter(caps);
  const snap = await adapter.getForegroundSnapshot();
  assert.equal((await adapter.performNodeAction({ id: snap.nodes[0].id, action: 'click', snapshotId: snap.snapshotId })).status, 'sent');
  assert.equal(caps.named('click').length, 1);
});

test('adapter only ever sends click: scroll and text-entry style actions on nodes are unsupported', async () => {
  const caps = fakeCaps();
  const adapter = createDeliverooNativeAdapter(caps);
  for (const action of ['scroll_forward', 'scroll_backward', 'long_click', 'set_text', 'focus', '', undefined]) {
    const snap = await adapter.getForegroundSnapshot();
    const out = await adapter.performNodeAction({ id: snap.nodes[0].id, action, snapshotId: snap.snapshotId });
    assert.equal(out.status, 'unsupported', String(action));
  }
  assert.equal((await adapter.performNodeAction(undefined)).status, 'unsupported');
  assert.equal(caps.calls.filter(([n]) => n === 'click').length, 0);
});

test('adapter: ids are single use, expire after the snapshot lifetime, and must match the snapshot', async () => {
  const caps = fakeCaps();
  const clock = { t: 0 };
  const adapter = createDeliverooNativeAdapter(caps, { now: () => clock.t });

  assert.equal((await adapter.performNodeAction({ id: 'x', action: 'click' })).status, 'blocked', 'no snapshot, no Deliveroo foreground');

  let snap = await adapter.getForegroundSnapshot();
  assert.equal((await adapter.performNodeAction({ id: snap.nodes[0].id, action: 'click', snapshotId: snap.snapshotId })).status, 'sent');
  assert.equal((await adapter.performNodeAction({ id: snap.nodes[0].id, action: 'click', snapshotId: snap.snapshotId })).status, 'stale', 'single use');

  snap = await adapter.getForegroundSnapshot();
  clock.t = 30_001;
  assert.equal((await adapter.performNodeAction({ id: snap.nodes[0].id, action: 'click', snapshotId: snap.snapshotId })).status, 'stale', '30 s lifetime');

  snap = await adapter.getForegroundSnapshot();
  assert.equal((await adapter.performNodeAction({ id: snap.nodes[0].id, action: 'click', snapshotId: 's999' })).status, 'stale', 'snapshot id mismatch');
  snap = await adapter.getForegroundSnapshot();
  assert.equal((await adapter.performNodeAction({ id: 'not-a-node', action: 'click', snapshotId: snap.snapshotId })).status, 'stale', 'unknown node');
  assert.equal(caps.named('click').length, 1, 'only the first, valid click reached native');

  caps.screen = RESTAURANTS.map((n) => ({ ...n }));
  const short = createDeliverooNativeAdapter({ ...caps, packageName: DELIVEROO_PACKAGE, getForegroundSnapshot: async () => ({ ...(await caps.getForegroundSnapshot()), maxAgeMs: 5000 }), performNodeAction: caps.performNodeAction }, { now: () => clock.t });
  snap = await short.getForegroundSnapshot();
  clock.t += 5001;
  assert.equal((await short.performNodeAction({ id: snap.nodes[0].id, action: 'click', snapshotId: snap.snapshotId })).status, 'stale', 'maxAgeMs from the snapshot is honoured');
});

test('adapter: disabled and non-clickable nodes are not clicked', async () => {
  const caps = fakeCaps({ screen: [button('Pizza Place, 25-35 min', { enabled: false, bounds: box(0) }), node('Burger Joint, 30 min', { bounds: box(100) })] });
  const adapter = createDeliverooNativeAdapter(caps);
  let snap = await adapter.getForegroundSnapshot();
  assert.equal((await adapter.performNodeAction({ id: snap.nodes[0].id, action: 'click', snapshotId: snap.snapshotId })).status, 'unsupported');
  snap = await adapter.getForegroundSnapshot();
  assert.equal((await adapter.performNodeAction({ id: snap.nodes[1].id, action: 'click', snapshotId: snap.snapshotId })).status, 'unsupported');
  assert.equal(caps.named('click').length, 0);
});

test('adapter: click, scroll and back are blocked unless the last snapshot was Deliveroo', async () => {
  const caps = fakeCaps();
  const adapter = createDeliverooNativeAdapter(caps);
  assert.equal((await adapter.scroll('down')).status, 'blocked', 'no snapshot, no package');
  assert.equal((await adapter.back()).status, 'blocked');

  const snap = await adapter.getForegroundSnapshot();
  caps.packageName = INSTAGRAM; // e.g. a later snapshot saw another app
  for (const out of [
    await adapter.performNodeAction({ id: snap.nodes[0].id, action: 'click', snapshotId: snap.snapshotId }),
    await adapter.scroll('down'),
    await adapter.back(),
  ]) {
    assert.equal(out.status, 'blocked');
    assert.equal(out.code, 'foreground_mismatch');
  }
  assert.equal(caps.calls.filter(([n]) => ['click', 'scroll', 'back'].includes(n)).length, 0);
});

test('adapter reports every native outcome to its observer, and a throwing observer cannot break it', async () => {
  const caps = fakeCaps();
  const seen = [];
  const adapter = createDeliverooNativeAdapter(caps, { onNativeResult: (r) => { seen.push(r); throw new Error('observer bug'); } });
  const snap = await adapter.getForegroundSnapshot();
  caps.actionResult = { status: 'stale', reason: 'node_changed' };
  const out = await adapter.performNodeAction({ id: snap.nodes[0].id, action: 'click', snapshotId: snap.snapshotId });
  assert.equal(out.status, 'stale');
  assert.deepEqual(seen.at(-1), { source: 'node', status: 'stale', code: 'node_changed' });
  assert.equal((await adapter.scroll('up')).status, 'sent');
  assert.equal((await adapter.back()).status, 'sent');
  caps.scrollResult = { status: 'blocked', reason: 'foreground_mismatch' };
  assert.equal((await adapter.scroll('up')).code, 'foreground_mismatch');
});

// --- Basket removal keeps its second confirmation ---

test('removing a basket item needs a second confirm tile; nothing is clicked before it', async () => {
  const { caps, ctl, events } = setup({ screen: BASKET });
  await ctl.start();
  await ctl.openChoices();
  assert.deepEqual(tileIdsOf(caps), ['dv-review-checkout', 'dv-remove-item', 'dv-back']);

  caps.choose('dv-remove-item');
  await idle();
  assert.equal(caps.named('click').length, 0, 'asked, not done');
  assert.deepEqual(results(events).map((r) => r.status), ['needs-confirmation']);
  assert.deepEqual(lastTiles(caps), [{ id: CONFIRM_CHOICE_ID, label: 'Confirm: Remove 1 x Calzone' }, { id: CANCEL_CHOICE_ID, label: 'Cancel' }]);
  assert.equal(ctl.state.view.pendingConfirmation.id, 'remove-item');

  caps.choose('dv-confirm');
  await idle();
  const clicks = caps.named('click');
  assert.equal(clicks.length, 1);
  assert.equal(clicks[0].action, 'click');
  assert.equal(caps.screen[2].text, 'Remove Calzone');
  assert.ok(clicks[0].id.endsWith('n2'), 'the Remove Calzone node');
  assert.deepEqual(tileIdsOf(caps), ['dv-review-checkout', 'dv-remove-item', 'dv-back'], 'back to the normal tiles');
  await ctl.stop();
});

test('cancelling a removal clicks nothing and a later confirm tile press is ignored', async () => {
  const { caps, ctl } = setup({ screen: BASKET });
  await ctl.start();
  await ctl.openChoices();
  caps.choose('dv-remove-item');
  await idle();
  caps.choose('dv-cancel');
  await idle();
  assert.equal(caps.named('click').length, 0);
  assert.deepEqual(tileIdsOf(caps), ['dv-review-checkout', 'dv-remove-item', 'dv-back']);
  caps.choose('dv-confirm');
  await idle();
  assert.equal(caps.named('click').length, 0, 'confirm tile is no longer shown');
  await ctl.stop();
});

test('an expired confirmation is refused and clicks nothing', async () => {
  const { caps, ctl, clock, events } = setup({ screen: BASKET });
  await ctl.start();
  await ctl.openChoices();
  caps.choose('dv-remove-item');
  await idle();
  clock.t += 9000; // the workflow's confirmation window is 8 s
  caps.choose('dv-confirm');
  await idle();
  assert.equal(caps.named('click').length, 0);
  assert.equal(results(events).at(-1).status, 'blocked');
  assert.deepEqual(tileIdsOf(caps), ['dv-review-checkout', 'dv-remove-item', 'dv-back']);
  await ctl.stop();
});

test('a confirmation for a basket whose screen changed is refused', async () => {
  const { caps, ctl } = setup({ screen: BASKET });
  await ctl.start();
  await ctl.openChoices();
  caps.choose('dv-remove-item');
  await idle();
  caps.screen = [...BASKET.slice(0, 2), button('Remove Pizza', { bounds: BASKET[2].bounds }), ...BASKET.slice(3)];
  caps.choose('dv-confirm');
  await idle();
  assert.equal(caps.named('click').length, 0);
  await ctl.stop();
});

test('review checkout navigates by click but the resulting checkout screen offers only Back', async () => {
  const { caps, ctl } = setup({ screen: BASKET });
  await ctl.start();
  await ctl.openChoices();
  caps.after = CHECKOUT;
  caps.choose('dv-review-checkout');
  await idle();
  assert.equal(caps.named('click').length, 1);
  assert.equal(caps.named('click')[0].action, 'click');
  assert.deepEqual(lastTiles(caps), [{ id: 'dv-back', label: 'Back' }]);
  assert.equal(ctl.state.view.screen, 'checkout');
  await ctl.stop();
});

// --- Ordering, lifecycle and wiring ---

test('events are processed one at a time', async () => {
  const { caps, ctl } = setup({ screen: UNKNOWN });
  await ctl.start();
  await ctl.openChoices();
  let release;
  caps.gate = { name: 'back', promise: new Promise((resolve) => { release = resolve; }) };
  caps.choose('dv-back');
  caps.choose('dv-back');
  caps.choose('dv-back');
  await idle();
  assert.equal(caps.named('back').length, 1, 'the others wait their turn');
  release();
  caps.gate = null;
  await idle();
  assert.equal(caps.maxActive, 1, 'never two native calls in flight');
  await ctl.stop();
});

test('stop during an in-flight refresh shows no tiles afterwards and clears last', async () => {
  const { caps, ctl } = setup();
  await ctl.start();
  let release;
  caps.gate = { name: 'snapshot', promise: new Promise((resolve) => { release = resolve; }) };
  const opening = ctl.openChoices();
  await idle();
  const stopping = ctl.stop('user');
  release();
  caps.gate = null;
  await Promise.all([opening, stopping]);
  assert.equal(caps.named('setChoices').length, 0);
  assert.equal(caps.calls.at(-1)[0], 'clearChoices');
  assert.equal(ctl.state.running, false);
  assert.equal(ctl.state.stopReason, 'user');
  assert.equal(caps.removed, 2);
});

test('start and stop are idempotent; stop is safe before start', async () => {
  const { caps, ctl } = setup();
  assert.equal((await ctl.stop()).status, 'stopped');
  assert.equal(caps.calls.length, 0, 'never started: nothing to clear');
  await ctl.start();
  const again = await ctl.start();
  assert.equal(again.status, 'running');
  assert.equal(caps.handlers.choice.length, 1, 'not subscribed twice');
  await ctl.stop();
  await ctl.stop();
  assert.equal(caps.named('clearChoices').length, 1);
  assert.equal(caps.handlers.choice.length, 0);
  assert.equal((await ctl.start()).status, 'running');
  assert.equal(caps.handlers.choice.length, 1);
  await ctl.stop();
});

test('listeners can unsubscribe and a throwing listener does not break the controller', async () => {
  const { caps, ctl } = setup();
  const seen = [];
  const off = ctl.subscribe((e) => seen.push(e.type));
  ctl.subscribe(() => { throw new Error('bad listener'); });
  assert.throws(() => ctl.subscribe('nope'), TypeError);
  await ctl.start();
  off();
  const count = seen.length;
  await ctl.openChoices();
  assert.equal(seen.length, count);
  assert.equal(caps.named('setChoices').length, 1);
  await ctl.stop();
});

test('works end to end with the real createCapabilities() over a fake plugin: guard, reserved ids, event filtering', async () => {
  const calls = [];
  const listeners = new Map();
  let seq = 0;
  let screen = RESTAURANTS;
  const plugin = {
    async getForegroundSnapshot(args) {
      calls.push(['getForegroundSnapshot', args]); seq += 1;
      return { status: 'ok', reason: 'none', packageName: DELIVEROO_PACKAGE, snapshotId: `s${seq}`, takenAt: 1, maxAgeMs: 30_000, truncated: false,
        screen: { width: 1080, height: 2400 }, nodes: screen.map((n, i) => ({ ...n, id: `s${seq}n${i}` })) };
    },
    async performNodeAction(args) { calls.push(['performNodeAction', args]); screen = MENU; return { status: 'ok', reason: 'none' }; },
    async scroll(args) { calls.push(['scroll', args]); return { status: 'ok', reason: 'none' }; },
    async back(args) { calls.push(['back', args]); return { status: 'ok', reason: 'none' }; },
    async setChoices(args) { calls.push(['setChoices', args]); return { status: 'ok', reason: 'none', count: args.choices.length }; },
    async clearChoices(args) { calls.push(['clearChoices', args]); return { status: 'ok', reason: 'none', count: 0 }; },
    async addListener(event, handler) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(handler);
      return { remove: async () => { listeners.set(event, listeners.get(event).filter((h) => h !== handler)); } };
    },
  };
  const emit = (event, data) => (listeners.get(event) ?? []).forEach((h) => h(data));
  const caps = createCapabilities(plugin);
  const ctl = createDeliverooNativeWorkflow(caps);

  await ctl.start();
  await ctl.openChoices();
  const set = calls.filter(([n]) => n === 'setChoices').at(-1)[1];
  assert.equal(set.expectedPackage, DELIVEROO_PACKAGE, 'guarded by the last snapshot package');
  assert.deepEqual(set.choices.map((c) => c.id), ['dv-open-restaurant', 'dv-open-basket', 'dv-back']);

  emit('select', { id: 'dv-place-order', label: 'x', targetPackage: DELIVEROO_PACKAGE }); // filtered by createCapabilities
  emit('select', { id: 'dv-open-restaurant', label: 'Open', targetPackage: DELIVEROO_PACKAGE });
  await idle();
  const click = calls.filter(([n]) => n === 'performNodeAction');
  assert.equal(click.length, 1);
  assert.deepEqual(click[0][1], { id: 's3n0', action: 'click', expectedPackage: DELIVEROO_PACKAGE });
  assert.deepEqual(calls.filter(([n]) => n === 'setChoices').at(-1)[1].choices.map((c) => c.id), ['dv-open-item', 'dv-quick-add', 'dv-open-basket', 'dv-back']);

  emit('targetChanged', { packageName: INSTAGRAM });
  await idle();
  assert.equal(ctl.state.running, false);
  assert.equal(ctl.state.stopReason, 'reset:targetChanged');
  assert.equal(caps.packageName, null);
  assert.equal(calls.at(-1)[0], 'clearChoices');
  assert.equal(listeners.get('select').length, 0);
  assert.equal(listeners.get('targetChanged').length, 0);
});
