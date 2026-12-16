import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTION_COOLDOWN_MS, buildChoices, analyzeSnapshot, createDeliverooWorkflow, DELIVEROO_MAX_CHOICES,
  DELIVEROO_PACKAGE_NAME, deliverooWorkflow, Screen,
} from '../src/workflows/deliveroo/index.js';

const n = (id, text, extra = {}) => ({ id, text, clickable: false, enabled: true, ...extra });
const btn = (id, text, extra = {}) => n(id, text, { clickable: true, ...extra });

const RESTAURANTS = [
  btn('r1', 'Pizza Place, 25-35 min'), btn('r2', 'Noodle Bar, 15-25 min'), btn('r3', 'Burger Joint, 30 min'),
  btn('r4', 'Sushi Spot, 20-30 min'), btn('r5', 'Curry House, 40 min'), btn('basket', 'View basket'),
];
const MENU = [
  btn('m1', 'Margherita £9.50', { bounds: { left: 0, top: 0, right: 100, bottom: 50 } }),
  btn('q1', 'Add', { bounds: { left: 80, top: 10, right: 90, bottom: 20 } }),
  btn('m2', 'Calzone £11.00', { bounds: { left: 0, top: 60, right: 100, bottom: 110 } }),
  btn('m3', 'Tiramisu £5.00 sold out'), btn('basket', 'View basket'), btn('back', 'Back'),
];
const ITEM = [
  n('t', 'Calzone'), btn('o1', 'Regular', { role: 'radio', checked: false }), btn('o2', 'Large', { role: 'radio', checked: false }),
  btn('add', 'Add 1 to basket £11.00'), btn('back', 'Back'), btn('basket', 'View basket'),
];
const BASKET = [
  n('title', 'Basket'), n('i1', '1 x Calzone'), btn('rm1', 'Remove Calzone', { parentId: 'i1' }),
  btn('co', 'Go to checkout'), btn('back', 'Back'),
];
const CHECKOUT = [
  n('a', 'Delivery address: 1 Main St'), n('tot', 'Total £11.00'), n('eta', 'Arrives in 25 min'),
  btn('chg', 'Change address'), btn('po', 'Place order £11.00'), btn('pay', 'Pay with Apple Pay'), btn('back', 'Back'),
];

function fake({ pkg = DELIVEROO_PACKAGE_NAME, nodes = RESTAURANTS, withBack = false } = {}) {
  const f = {
    pkg, nodes, calls: [], seq: 0, response: { status: 'sent' }, fail: false, nextNodes: null,
    getForegroundSnapshot() { return Promise.resolve(f.pkg === null ? null : { packageName: f.pkg, snapshotId: `s${f.seq}`, nodes: f.nodes }); },
    performNodeAction(req) {
      f.calls.push(['node', req]);
      if (f.fail) return Promise.reject(new Error('boom'));
      if (f.nextNodes) { f.nodes = f.nextNodes; f.seq++; }
      return Promise.resolve(f.response);
    },
    scroll(dir) { f.calls.push(['scroll', dir]); return Promise.resolve(f.response); },
  };
  if (withBack) f.back = () => { f.calls.push(['back']); return Promise.resolve(f.response); };
  return f;
}
function make(opts, extra = {}) {
  const adapter = fake(opts);
  const clock = { t: 10_000 };
  const wf = createDeliverooWorkflow({ adapter, now: () => clock.t, ...extra });
  const tick = (ms = ACTION_COOLDOWN_MS + 1) => { clock.t += ms; };
  return { adapter, wf, clock, tick };
}

test('registration descriptor', () => {
  assert.equal(deliverooWorkflow.packageName, 'com.deliveroo.orderapp');
  assert.equal(deliverooWorkflow.maxChoices, 4);
});

test('inactive outside Deliveroo: no choices and no device actions', async () => {
  const { adapter, wf } = make({ pkg: 'com.instagram.android' });
  const view = await wf.getView();
  assert.equal(view.active, false);
  assert.deepEqual(view.choices, []);
  for (const ev of [{ type: 'back' }, { type: 'choose', id: 'open-restaurant' }, { type: 'gaze-scroll', direction: 'down' }]) {
    assert.equal((await wf.handleEvent(ev)).status, 'inactive');
  }
  assert.equal(adapter.calls.length, 0);
});

test('missing snapshot or adapter fails closed', async () => {
  const { wf, adapter } = make({ pkg: null });
  assert.equal((await wf.handleEvent({ type: 'back' })).status, 'blocked');
  assert.equal((await wf.getView()).active, false);
  const bare = createDeliverooWorkflow({});
  assert.equal((await bare.handleEvent({ type: 'back' })).status, 'blocked');
  assert.equal(adapter.calls.length, 0);
});

test('screen classification', () => {
  const screens = [[RESTAURANTS, Screen.RESTAURANTS], [MENU, Screen.MENU], [ITEM, Screen.ITEM], [BASKET, Screen.BASKET],
    [CHECKOUT, Screen.CHECKOUT], [[n('x', 'Hello')], Screen.UNKNOWN],
    [[n('c', 'Items from a different restaurant'), btn('ns', 'Start new basket')], Screen.CONFLICT]];
  for (const [nodes, want] of screens) assert.equal(analyzeSnapshot({ nodes }).screen, want);
});

test('never more than four choices, on every screen', async () => {
  for (const nodes of [RESTAURANTS, MENU, ITEM, BASKET, CHECKOUT, []]) {
    const { wf } = make({ nodes });
    const view = await wf.getView();
    assert.ok(view.choices.length <= DELIVEROO_MAX_CHOICES, view.screen);
  }
  const crowded = analyzeSnapshot({ nodes: ITEM });
  crowded.items = Array.from({ length: 20 }, (_, i) => ({ nodeId: `x${i}`, label: `x${i}`, remove: 'y', quickAdd: 'z' }));
  crowded.screen = Screen.MENU; crowded.basket = { nodeId: 'b', label: 'b' };
  const c = buildChoices(crowded, 3);
  assert.ok(c.length <= 4);
  assert.equal(c.at(-1).id, 'back');
});

test('restaurant list: focus-based choose, basket and back', async () => {
  const { wf, adapter } = make();
  let view = await wf.getView();
  assert.deepEqual(view.choices.map((c) => c.id), ['open-restaurant', 'open-basket', 'back']);
  assert.equal(view.choices[0].label, 'Open Pizza Place, 25-35 min');
  await wf.handleEvent({ type: 'focus', direction: 'next' });
  await wf.getView();
  adapter.nextNodes = MENU;
  const out = await wf.handleEvent({ type: 'choose', id: 'open-restaurant' });
  assert.equal(out.status, 'sent');
  assert.equal(out.verified, true);
  assert.deepEqual(adapter.calls[0][1], { id: 'r2', action: 'click', packageName: 'com.deliveroo.orderapp', snapshotId: 's0' });
});

test('choosing something that is not currently offered is blocked', async () => {
  const { wf, adapter } = make();
  await wf.getView();
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'add-to-basket' })).status, 'blocked');
  assert.equal(adapter.calls.length, 0);
});

test('stale screen after a change is rejected before any click', async () => {
  const { wf, adapter } = make();
  await wf.getView();
  adapter.nodes = MENU;
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'open-restaurant' })).status, 'stale');
  await wf.getView();
  adapter.nodes = MENU.map((x) => (x.id === 'm1' ? { ...x, text: 'Other £1.00' } : x));
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'open-item' })).status, 'stale');
  assert.equal(adapter.calls.length, 0);
});

test('menu quick-add pairs with the focused meal and skips sold out items', async () => {
  const { wf, adapter } = make({ nodes: MENU });
  const view = await wf.getView();
  assert.deepEqual(view.choices.map((c) => c.id), ['open-item', 'quick-add', 'open-basket', 'back']);
  const out = await wf.handleEvent({ type: 'choose', id: 'quick-add' });
  assert.equal(out.status, 'sent');
  assert.equal(adapter.calls[0][1].id, 'q1');
  assert.equal(out.verified, false); // UI unchanged, so success is not claimed
  assert.match(out.note, /does not confirm/);
  assert.ok(!view.choices.some((c) => /Tiramisu/.test(c.label)));
});

test('no automatic retry and cooldown after an action', async () => {
  const { wf, adapter, tick } = make({ nodes: MENU });
  await wf.getView();
  await wf.handleEvent({ type: 'choose', id: 'quick-add' });
  await wf.getView();
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'quick-add' })).status, 'blocked');
  assert.equal(adapter.calls.length, 1);
  tick();
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'quick-add' })).status, 'sent');
});

test('item screen: options plus add to basket; disabled add is not offered', async () => {
  const { wf, adapter } = make({ nodes: ITEM });
  let view = await wf.getView();
  assert.deepEqual(view.choices.map((c) => c.id), ['select-option', 'add-to-basket', 'open-basket', 'back']);
  await wf.handleEvent({ type: 'focus', direction: 'next' });
  view = await wf.getView();
  assert.equal(view.choices[0].label, 'Choose Large');
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'select-option' })).status, 'sent');
  assert.equal(adapter.calls[0][1].id, 'o2');
  adapter.nodes = ITEM.map((x) => (x.id === 'add' ? { ...x, enabled: false } : x));
  view = await wf.getView();
  assert.ok(!view.choices.some((c) => c.id === 'add-to-basket'));
});

test('basket conflict shows no way to replace the basket', async () => {
  const nodes = [n('c', 'Items from a different restaurant'), btn('ns', 'Start new basket'), btn('back', 'Back')];
  const { wf, adapter } = make({ nodes });
  const view = await wf.getView();
  assert.deepEqual(view.choices.map((c) => c.id), ['back']);
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'start-new-basket' })).status, 'blocked');
  assert.equal(adapter.calls.length, 0);
});

test('basket removal needs an explicit matching confirmation', async () => {
  const { wf, adapter, tick, clock } = make({ nodes: BASKET });
  const view = await wf.getView();
  assert.deepEqual(view.choices.map((c) => c.id), ['review-checkout', 'remove-item', 'back']);
  const ask = await wf.handleEvent({ type: 'choose', id: 'remove-item' });
  assert.equal(ask.status, 'needs-confirmation');
  assert.equal(adapter.calls.length, 0);
  assert.equal((await wf.getView()).pendingConfirmation.id, 'remove-item');
  // A confirm without a pending request, or after another event, does nothing.
  await wf.handleEvent({ type: 'focus', direction: 'next' });
  assert.equal((await wf.handleEvent({ type: 'confirm', id: 'remove-item' })).status, 'blocked');
  assert.equal(adapter.calls.length, 0);
  // Expired confirmations are refused.
  await wf.handleEvent({ type: 'choose', id: 'remove-item' });
  clock.t += 9000;
  assert.equal((await wf.handleEvent({ type: 'confirm', id: 'remove-item' })).status, 'blocked');
  // Happy path.
  tick();
  await wf.handleEvent({ type: 'choose', id: 'remove-item' });
  const done = await wf.handleEvent({ type: 'confirm', id: 'remove-item' });
  assert.equal(done.status, 'sent');
  assert.equal(adapter.calls.length, 1);
  assert.equal(adapter.calls[0][1].id, 'rm1');
});

test('checkout is a human-confirmation stop: nothing but Back, no payment clicks', async () => {
  const { wf, adapter, tick } = make({ nodes: CHECKOUT });
  const view = await wf.getView();
  assert.deepEqual(view.choices.map((c) => c.id), ['back']);
  assert.equal(view.humanConfirmation.required, true);
  assert.ok(view.humanConfirmation.summary.some((s) => /Total/.test(s)));
  for (const id of ['place-order', 'pay', 'payment', 'change-address', 'open-restaurant', 'review-checkout']) {
    const out = await wf.handleEvent({ type: 'choose', id });
    assert.ok(['human-required', 'blocked'].includes(out.status), `${id}: ${out.status}`);
    tick();
  }
  assert.equal((await wf.handleEvent({ type: 'confirm', id: 'place-order' })).status, 'human-required');
  assert.equal(adapter.calls.length, 0);
});

test('human-only nodes are refused even through the click path', async () => {
  const nodes = [...BASKET.filter((x) => x.id !== 'co'), btn('co', 'Go to checkout')];
  const { wf, adapter } = make({ nodes });
  await wf.getView();
  adapter.nodes = nodes.map((x) => (x.id === 'co' ? { ...x, text: 'Go to checkout and pay now' } : x));
  const out = await wf.handleEvent({ type: 'choose', id: 'review-checkout' });
  assert.notEqual(out.status, 'sent');
  assert.equal(adapter.calls.length, 0);
  for (const label of ['Place order', 'Pay now', 'Change delivery address', 'Add a card', 'Apple Pay']) {
    const info = analyzeSnapshot({ nodes: [...ITEM, btn('x', label)] });
    assert.ok(![info.basket, info.addToBasket, info.checkout, ...info.options].some((c) => c?.nodeId === 'x'));
  }
});

test('gaze scroll is separate from choices, browsing-only, and uses the adapter', async () => {
  const { wf, adapter, tick } = make();
  assert.equal((await wf.handleEvent({ type: 'gaze-scroll', direction: 'down' })).status, 'sent');
  assert.deepEqual(adapter.calls[0], ['scroll', 'down']);
  tick();
  assert.equal((await wf.handleEvent({ type: 'gaze-scroll', direction: 'sideways' })).status, 'blocked');
  await wf.handleEvent({ type: 'open-choices' });
  assert.equal((await wf.getView()).scroll.up, false);
  assert.equal((await wf.handleEvent({ type: 'gaze-scroll', direction: 'up' })).status, 'blocked');
  await wf.handleEvent({ type: 'close-choices' });
  tick();
  assert.equal((await wf.handleEvent({ type: 'gaze-scroll', direction: 'up' })).status, 'sent');
  assert.equal(adapter.calls.filter((c) => c[0] === 'scroll').length, 2);
});

test('head motion toggle: tilt only when on and calibrated; Back works either way', async () => {
  const { wf, adapter, tick } = make({ nodes: MENU, withBack: true });
  assert.equal((await wf.getView()).headMotion, false);
  assert.equal((await wf.handleEvent({ type: 'head-tilt' })).status, 'blocked');
  assert.equal(adapter.calls.length, 0);
  // Non-head mode offers the same action.
  assert.equal((await wf.handleEvent({ type: 'back' })).status, 'sent');
  tick();
  const before = (await wf.getView()).screen;
  assert.equal((await wf.handleEvent({ type: 'toggle-head-motion' })).headMotion, true);
  assert.equal((await wf.getView()).screen, before); // toggling does not navigate
  assert.equal((await wf.handleEvent({ type: 'head-tilt' })).status, 'blocked'); // not calibrated
  await wf.handleEvent({ type: 'head-calibrated' });
  assert.equal((await wf.handleEvent({ type: 'head-tilt' })).status, 'sent');
  tick();
  assert.equal((await wf.handleEvent({ type: 'back' })).status, 'sent'); // toolbar Back still works
  assert.deepEqual(adapter.calls.map((c) => c[0]), ['back', 'back', 'back']);
  assert.equal((await wf.handleEvent({ type: 'toggle-head-motion' })).headMotion, false);
});

test('back falls back to a visible back control and reports when unavailable', async () => {
  const { wf, adapter, tick } = make({ nodes: MENU });
  assert.equal((await wf.handleEvent({ type: 'back' })).status, 'sent');
  assert.equal(adapter.calls[0][1].id, 'back');
  tick();
  adapter.nodes = RESTAURANTS;
  assert.equal((await wf.handleEvent({ type: 'back' })).status, 'unsupported');
});

test('native refusals and exceptions are surfaced, never reported as success', async () => {
  const { wf, adapter, tick } = make({ nodes: MENU });
  await wf.getView();
  adapter.response = { status: 'stale', reason: 'old snapshot' };
  const stale = await wf.handleEvent({ type: 'choose', id: 'open-item' });
  assert.deepEqual([stale.status, stale.reason], ['stale', 'old snapshot']);
  tick();
  adapter.response = 'weird';
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'open-item' })).status, 'error');
  tick();
  adapter.fail = true;
  const err = await wf.handleEvent({ type: 'choose', id: 'open-item' });
  assert.equal(err.status, 'error');
  assert.equal(err.reason, 'boom');
});

test('app switch clears pending state and a concurrent event is rejected as busy', async () => {
  const { wf, adapter } = make({ nodes: BASKET });
  await wf.getView();
  await wf.handleEvent({ type: 'choose', id: 'remove-item' });
  assert.equal((await wf.handleEvent({ type: 'app-changed' })).status, 'blocked');
  assert.equal(wf.state.pending, null);
  await wf.getView();
  let release;
  adapter.getForegroundSnapshot = () => new Promise((r) => { release = () => r({ packageName: DELIVEROO_PACKAGE_NAME, snapshotId: 'z', nodes: BASKET }); });
  const first = wf.handleEvent({ type: 'back' });
  assert.equal((await wf.handleEvent({ type: 'back' })).status, 'busy');
  release();
  await first;
});

test('foreground change between view and action blocks the action', async () => {
  const { wf, adapter } = make({ nodes: MENU });
  await wf.getView();
  adapter.pkg = 'com.android.chrome';
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'open-item' })).status, 'inactive');
  assert.equal(adapter.calls.length, 0);
});
