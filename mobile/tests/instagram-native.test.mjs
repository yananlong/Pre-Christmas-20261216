import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createInstagramNativeWorkflow, createInstagramNativeAdapter, INSTAGRAM_PACKAGE,
} from '../src/workflows/instagram/native.js';
import { INSTAGRAM_MAX_CHOICES } from '../src/workflows/instagram/index.js';

const SCREEN = { width: 1000, height: 2000 };
const bounds = (top, bottom = top + 100) => ({ left: 0, top, right: 1000, bottom });
const node = (o) => ({ role: 'View', text: '', description: '', viewId: '', clickable: true, scrollable: false, editable: false, enabled: true, ...o });
const ok = (extra = {}) => ({ status: 'ok', reason: 'none', ...extra });
const tick = () => new Promise((resolve) => setImmediate(resolve));

/**
 * Fake of createCapabilities(): native-shaped results (status ok|blocked|stale|unsupported|error,
 * `description`, ids that change with every snapshot and expire after any action) around a tiny
 * Instagram.
 */
function fakeCaps(init = {}) {
  const s = {
    pkg: INSTAGRAM_PACKAGE, screen: 'feed', liked: false, recipients: ['ana', 'bo', 'cy'], sentTo: null,
    perRowSend: true, selectedRow: null, gen: 0, current: null, calls: [], packageName: null,
    snapshotResult: null, actionResult: null, scrollResult: null, backResult: null, setChoicesResult: null,
    ignoreLike: false, shown: [], truncated: false, ...init,
  };
  const handlers = { select: [], reset: [] };
  const feed = () => [
    node({ viewId: 'com.instagram.android:id/row_feed_photo_profile_name', text: 'alice', bounds: bounds(700, 760), clickable: false }),
    node({ viewId: 'com.instagram.android:id/row_feed_button_like', description: s.liked ? 'Liked' : 'Like', bounds: bounds(900) }),
    node({ viewId: 'com.instagram.android:id/row_feed_button_comment', description: 'Comment', bounds: bounds(900) }),
    node({ viewId: 'com.instagram.android:id/row_feed_button_share', description: 'Send post', bounds: bounds(900) }),
  ];
  const sheet = () => {
    const out = [];
    s.recipients.forEach((name, i) => {
      out.push(node({ viewId: 'com.instagram.android:id/row_user_container_base', bounds: bounds(300 + i * 150, 440 + i * 150) }),
        node({ viewId: 'com.instagram.android:id/row_user_primary_name', text: name, bounds: bounds(310 + i * 150, 350 + i * 150), clickable: false }));
      if (s.perRowSend) out.push(node({ viewId: 'com.instagram.android:id/row_user_send_button', text: s.sentTo === name ? 'Sent' : 'Send', bounds: { left: 800, top: 310 + i * 150, right: 950, bottom: 400 + i * 150 } }));
    });
    return out;
  };
  const world = () => (s.screen === 'sheet' ? sheet() : feed());
  const stale = (reason = 'no_snapshot') => ({ status: 'stale', reason });
  const guardFail = (expected) => (expected && s.pkg !== expected ? { status: 'blocked', reason: 'foreground_mismatch' } : null);

  const caps = {
    s,
    get packageName() { return s.packageName; },
    async getForegroundSnapshot() {
      s.calls.push(['snapshot']);
      if (s.snapshotResult) { const r = typeof s.snapshotResult === 'function' ? s.snapshotResult() : s.snapshotResult; if (r) { if (['foreground_mismatch', 'not_approved'].includes(r.reason)) s.packageName = null; return { nodes: [], ...r }; } }
      s.gen += 1;
      const nodes = world().map((n, i) => ({ ...n, id: `s${s.gen}n${i}` }));
      s.current = { gen: s.gen, nodes };
      s.packageName = s.pkg;
      return ok({ packageName: s.pkg, snapshotId: `s${s.gen}`, takenAt: Date.now(), maxAgeMs: 30000, truncated: s.truncated, screen: SCREEN, nodes });
    },
    async performNodeAction({ id, action }) {
      s.calls.push(['action', id, action]);
      if (s.actionResult) return typeof s.actionResult === 'function' ? s.actionResult(id) : s.actionResult;
      const mismatch = guardFail(s.packageName); if (mismatch) return mismatch;
      const target = s.current?.nodes.find((n) => n.id === id);
      s.current = null; // every attempt discards the snapshot
      if (!target) return stale();
      if (target.viewId.endsWith('row_feed_button_like') && !s.ignoreLike) s.liked = true;
      if (target.viewId.endsWith('row_feed_button_share')) s.screen = 'sheet';
      if (target.viewId.endsWith('row_user_send_button')) {
        const idx = Number(/n(\d+)$/.exec(id)[1]);
        s.sentTo = s.recipients[Math.floor(idx / 3)];
      }
      return ok({ effect: 'click' });
    },
    async scroll(direction) { s.calls.push(['scroll', direction]); s.current = null; return s.scrollResult ?? ok(); },
    async back() { s.calls.push(['back']); s.current = null; s.screen = 'feed'; return s.backResult ?? ok(); },
    async setChoices(choices) {
      s.calls.push(['setChoices', choices]);
      if (choices.length > 4) throw new RangeError('At most 4 choices');
      if (s.setChoicesResult) return s.setChoicesResult;
      s.shown = choices;
      return ok({ count: choices.length });
    },
    async clearChoices() { s.calls.push(['clearChoices']); s.shown = []; return ok({ count: 0 }); },
    onChoice(handler) { handlers.select.push(handler); return { remove: async () => { handlers.select = handlers.select.filter((h) => h !== handler); } }; },
    onReset(handler) { handlers.reset.push(handler); return { remove: async () => { handlers.reset = handlers.reset.filter((h) => h !== handler); } }; },
    // Test helpers: what the native overlay does when the user confirms a tile / the app changes.
    choose(id, extra = {}) { for (const h of [...handlers.select]) h({ id, label: id, targetPackage: s.pkg, ...extra }); },
    reset(event = 'targetChanged') { s.packageName = null; for (const h of [...handlers.reset]) h({ event }); },
    listenerCount: () => handlers.select.length + handlers.reset.length,
  };
  return caps;
}

const actions = (caps) => caps.s.calls.filter((c) => c[0] === 'action');
const lastChoices = (caps) => caps.s.calls.filter((c) => c[0] === 'setChoices').at(-1)?.[1];
async function started(init, options) {
  const caps = fakeCaps(init);
  const ig = createInstagramNativeWorkflow(caps, options);
  await ig.start();
  return { caps, ig };
}

test('start shows at most four ig:-prefixed choices through setChoices', async () => {
  const { caps, ig } = await started();
  assert.equal(ig.getStatus().state, 'active');
  assert.deepEqual(caps.s.shown.map((c) => c.id), ['ig:like', 'ig:open-comments', 'ig:share', 'ig:back']);
  assert.ok(caps.s.shown.length <= INSTAGRAM_MAX_CHOICES);
  assert.match(caps.s.shown[0].label, /alice/);
  // The native overlay reserves "back"; nothing we send may collide with it.
  assert.ok(caps.s.shown.every((c) => !['back', 'stop'].includes(c.id)));
  assert.equal(actions(caps).length, 0);
});

test('a confirmed Like choice clicks the focused post once, verifies, and refreshes choices', async () => {
  const { caps, ig } = await started();
  const updates = [];
  ig.subscribe((u) => updates.push(u.type));
  caps.choose('ig:like');
  await tick(); await tick();
  assert.equal(caps.s.liked, true);
  assert.equal(actions(caps).length, 1);
  assert.equal(actions(caps)[0][2], 'click');
  assert.equal(ig.getStatus().lastResult.status, 'done');
  assert.match(lastChoices(caps).find((c) => c.id === 'ig:like').label, /^Liked/);
  assert.ok(updates.includes('result') && updates.includes('view'));
  // Liking again is a no-op: it never toggles the like off.
  caps.choose('ig:like');
  await tick(); await tick();
  assert.equal(ig.getStatus().lastResult.status, 'noop');
  assert.equal(actions(caps).length, 1);
});

test('node ids stay valid across native snapshots, which renumber every time', async () => {
  const caps = fakeCaps();
  const adapter = createInstagramNativeAdapter(caps);
  const a = await adapter.getForegroundSnapshot();
  const b = await adapter.getForegroundSnapshot();
  assert.notEqual(caps.s.current.nodes[0].id, 's1n0');
  assert.deepEqual(a.nodes.map((n) => n.id), b.nodes.map((n) => n.id));
  assert.equal(new Set(a.nodes.map((n) => n.id)).size, a.nodes.length);
  // Like state flipping does not change the like button's id.
  caps.s.liked = true;
  const c = await adapter.getForegroundSnapshot();
  assert.equal(c.nodes[1].id, a.nodes[1].id);
  assert.equal(c.nodes[1].contentDescription, 'Liked');
});

test('adapter maps native nodes: description, screen viewport, no parent ids, edge-clipped nodes hidden', async () => {
  const caps = fakeCaps();
  caps.getForegroundSnapshot = async () => ok({
    packageName: INSTAGRAM_PACKAGE, snapshotId: 's1', screen: SCREEN, truncated: true,
    nodes: [
      node({ id: 's1n0', viewId: 'a:id/x', description: 'Like', bounds: bounds(900) }),
      node({ id: 's1n1', viewId: 'a:id/y', description: 'Cut off', bounds: bounds(1950, 2000) }),
      node({ id: 's1n2', viewId: 'a:id/z', description: 'Under status bar', bounds: bounds(0, 40) }),
    ],
  });
  const adapter = createInstagramNativeAdapter(caps);
  const snap = await adapter.getForegroundSnapshot();
  assert.deepEqual(snap.viewport, { left: 0, top: 0, right: 1000, bottom: 2000 });
  assert.equal(snap.nodes[0].contentDescription, 'Like');
  assert.equal('parentId' in snap.nodes[0], false);
  assert.deepEqual(snap.nodes.map((n) => n.visibleToUser), [true, false, false]);
  assert.equal(adapter.truncated(), true);
  const loose = await createInstagramNativeAdapter(caps, { edgeGuard: false }).getForegroundSnapshot();
  assert.deepEqual(loose.nodes.map((n) => n.visibleToUser), [true, true, true]);
});

test('statuses map ok to accepted and pass blocked, stale, unsupported and error through with readable reasons', async () => {
  const cases = [
    [ok(), 'accepted'],
    [{ status: 'blocked', reason: 'action_not_supported' }, 'blocked'],
    [{ status: 'stale', reason: 'node_changed' }, 'stale'],
    [{ status: 'unsupported', reason: 'action_not_supported' }, 'unsupported'],
    [{ status: 'error', reason: 'dispatch_failed' }, 'error'],
  ];
  for (const [native, expected] of cases) {
    const caps = fakeCaps();
    const adapter = createInstagramNativeAdapter(caps);
    const snap = await adapter.getForegroundSnapshot();
    caps.s.actionResult = native;
    const r = await adapter.performNodeAction({ id: snap.nodes[1].id, action: 'click' });
    assert.equal(r.status, expected);
    if (expected !== 'accepted') assert.match(r.reason, /\w{5}/);
  }
  const caps = fakeCaps();
  const adapter = createInstagramNativeAdapter(caps);
  const snap = await adapter.getForegroundSnapshot();
  caps.s.actionResult = { status: 'weird' };
  assert.equal((await adapter.performNodeAction({ id: snap.nodes[1].id, action: 'click' })).status, 'weird'); // workflow normalises unknown to error
  caps.s.actionResult = null;
  const again = await adapter.getForegroundSnapshot();
  caps.performNodeAction = async () => { throw new Error('boom'); };
  assert.equal((await adapter.performNodeAction({ id: again.nodes[1].id, action: 'click' })).status, 'error');
});

test('adapter never acts without a fresh Instagram snapshot, on unknown ids, or for non-click actions', async () => {
  const caps = fakeCaps();
  const adapter = createInstagramNativeAdapter(caps);
  assert.equal((await adapter.performNodeAction({ id: 'x', action: 'click' })).status, 'blocked');
  assert.equal((await adapter.scroll('down')).status, 'blocked');
  assert.equal((await adapter.back()).status, 'blocked');
  const snap = await adapter.getForegroundSnapshot();
  assert.equal((await adapter.performNodeAction({ id: 'not-a-node', action: 'click' })).status, 'stale');
  assert.equal((await adapter.performNodeAction({ id: snap.nodes[1].id, action: 'scroll_forward' })).status, 'unsupported');
  // After one attempt the native snapshot is gone: a second action needs a new snapshot.
  assert.equal((await adapter.performNodeAction({ id: snap.nodes[1].id, action: 'click' })).status, 'blocked');
  assert.equal((await adapter.scroll('up')).status, 'blocked');
  assert.deepEqual(caps.s.calls.filter((c) => c[0] === 'scroll'), []);
});

test('a different foreground app: choices cleared, nothing is ever clicked, scrolled or sent back', async () => {
  const { caps, ig } = await started({ pkg: 'com.android.chrome' });
  assert.equal(ig.getStatus().state, 'paused');
  assert.deepEqual(caps.s.shown, []);
  assert.equal(caps.s.calls.some((c) => c[0] === 'clearChoices'), true);
  for (const result of [await ig.scroll('down'), await ig.back(), await ig.confirmDeliberate()]) assert.equal(result.status, 'blocked');
  assert.deepEqual(caps.s.calls.filter((c) => ['action', 'scroll', 'back'].includes(c[0])), []);
});

test('blocked/foreground_mismatch on a snapshot stops and clears choices', async () => {
  for (const reason of ['foreground_mismatch', 'not_approved', 'accessibility_disconnected', 'package_not_allowed']) {
    const { caps, ig } = await started();
    assert.equal(ig.getStatus().state, 'active');
    caps.s.snapshotResult = { status: 'blocked', reason };
    caps.choose('ig:open-comments'); // any choice forces a fresh snapshot
    await tick(); await tick();
    assert.equal(ig.getStatus().state, 'paused', reason);
    assert.deepEqual(caps.s.shown, []);
    assert.deepEqual(ig.getStatus().choices, []);
    assert.equal(actions(caps).length, 0);
  }
});

test('blocked/foreground_mismatch on a click stops, clears choices and does nothing further', async () => {
  const { caps, ig } = await started();
  caps.s.actionResult = { status: 'blocked', reason: 'foreground_mismatch' };
  caps.choose('ig:like');
  await tick(); await tick();
  assert.equal(ig.getStatus().state, 'paused');
  assert.deepEqual(caps.s.shown, []);
  assert.equal(actions(caps).length, 1); // no retry, no verification snapshot used to act again
  caps.s.actionResult = null;
  assert.equal((await ig.scroll('down')).status, 'blocked');
  assert.equal(caps.s.calls.some((c) => c[0] === 'scroll'), false);
});

test('a scroll or back refused with foreground_mismatch pauses the controller', async () => {
  for (const [method, key, arg] of [['scroll', 'scrollResult', 'down'], ['back', 'backResult']]) {
    const { caps, ig } = await started();
    caps.s[key] = { status: 'blocked', reason: 'foreground_mismatch' };
    const result = await ig[method](arg);
    assert.notEqual(result.status, 'done');
    assert.equal(ig.getStatus().state, 'paused');
    assert.deepEqual(caps.s.shown, []);
  }
});

test('stale click: reported, not retried, choices refreshed', async () => {
  const { caps, ig } = await started();
  caps.s.actionResult = { status: 'stale', reason: 'node_changed' };
  caps.choose('ig:like');
  await tick(); await tick();
  assert.equal(ig.getStatus().lastResult.status, 'stale');
  assert.equal(actions(caps).length, 1);
  assert.equal(ig.getStatus().state, 'active');
  assert.ok(caps.s.shown.length > 0);
  assert.equal(caps.s.liked, false);
});

test('stale snapshot (snapshot_stale) pauses without acting', async () => {
  const { caps, ig } = await started();
  caps.s.snapshotResult = { status: 'stale', reason: 'snapshot_stale' };
  assert.equal((await ig.refresh()).state, 'paused');
  assert.deepEqual(caps.s.shown, []);
  assert.equal(actions(caps).length, 0);
});

test('unsupported click and error click surface their status and never retry', async () => {
  for (const status of ['unsupported', 'error']) {
    const { caps, ig } = await started();
    caps.s.actionResult = { status, reason: status === 'error' ? 'dispatch_failed' : 'action_not_supported' };
    caps.choose('ig:like');
    await tick(); await tick();
    assert.equal(ig.getStatus().lastResult.status, status);
    assert.equal(actions(caps).length, 1);
    assert.equal(caps.s.liked, false);
  }
});

test('error from the native snapshot pauses; a throwing plugin never rejects to the shell', async () => {
  const { caps, ig } = await started();
  caps.getForegroundSnapshot = async () => { throw new Error('bridge down'); };
  const status = await ig.refresh();
  assert.equal(status.state, 'paused');
  const result = await ig.scroll('down');
  assert.equal(result.status, 'blocked');
  caps.getForegroundSnapshot = async () => ({ status: 'error', reason: 'dispatch_failed', nodes: [] });
  assert.equal((await ig.refresh()).state, 'paused');
});

test('setChoices refused: controller pauses; thrown setChoices is contained', async () => {
  const caps = fakeCaps({ setChoicesResult: { status: 'blocked', reason: 'not_approved' } });
  const ig = createInstagramNativeWorkflow(caps);
  assert.equal((await ig.start()).state, 'paused');
  const caps2 = fakeCaps();
  caps2.setChoices = async () => { throw new TypeError('bad choices'); };
  const ig2 = createInstagramNativeWorkflow(caps2);
  assert.equal((await ig2.start()).state, 'paused');
  assert.equal(caps2.s.calls.some((c) => c[0] === 'clearChoices'), true);
});

test('long recipient names are shortened to the 60-character label limit; ids stay within the native pattern', async () => {
  const long = 'x'.repeat(100);
  const { caps, ig } = await started({ screen: 'sheet', recipients: [long, 'bo', 'cy', 'di', 'ed'] });
  assert.equal(ig.getStatus().state, 'active');
  assert.ok(caps.s.shown.length <= 4);
  assert.ok(caps.s.shown.every((c) => c.label.length <= 60 && /^[A-Za-z0-9_.:-]{1,40}$/.test(c.id)));
  assert.ok(caps.s.shown.some((c) => c.id === 'ig:more-recipients'));
});

test('sharing: a plain choice dwell never sends; only confirmDeliberate() does', async () => {
  const { caps, ig } = await started();
  caps.choose('ig:share'); await tick(); await tick();
  assert.deepEqual(caps.s.shown.map((c) => c.label).slice(0, 3), ['ana', 'bo', 'cy']);
  caps.choose('ig:recipient:1'); await tick(); await tick();
  assert.deepEqual(caps.s.shown.map((c) => c.id), ['ig:send', 'ig:back', 'ig:cancel']);
  assert.match(caps.s.shown[0].label, /Send to bo/);
  assert.equal(ig.getStatus().sendArmed, true);
  assert.equal(ig.getStatus().view.confirmation.recipient, 'bo');
  const before = actions(caps).length;
  // Plain confirmation of the Send tile, even with a forged deliberate flag, sends nothing.
  caps.choose('ig:send'); await tick(); await tick();
  caps.choose('ig:send', { deliberate: true }); await tick(); await tick();
  assert.equal(caps.s.sentTo, null);
  assert.equal(actions(caps).length, before);
  assert.equal(ig.getStatus().lastResult.status, 'blocked');
  // The explicit call sends exactly once.
  const result = await ig.confirmDeliberate();
  assert.equal(result.status, 'done');
  assert.equal(caps.s.sentTo, 'bo');
  assert.equal(actions(caps).length, before + 1);
  // Nothing left to confirm: the controller is back on the recipient list.
  assert.equal((await ig.confirmDeliberate()).status, 'blocked');
  assert.equal(actions(caps).length, before + 1);
});

test('confirmDeliberate refuses when no Send choice is on screen', async () => {
  const { caps, ig } = await started();
  assert.equal((await ig.confirmDeliberate()).status, 'blocked');
  assert.equal(actions(caps).length, 0);
});

test('confirmDeliberate is refused after the foreground changed, even though Send was staged', async () => {
  const { caps, ig } = await started();
  caps.choose('ig:share'); await tick(); await tick();
  caps.choose('ig:recipient:0'); await tick(); await tick();
  const before = actions(caps).length;
  caps.s.pkg = 'com.android.chrome';
  const result = await ig.confirmDeliberate();
  assert.notEqual(result.status, 'done');
  assert.equal(caps.s.sentTo, null);
  assert.equal(actions(caps).length, before);
  assert.equal(ig.getStatus().state, 'paused');
  assert.deepEqual(caps.s.shown, []);
});

test('send dispatch error leaves nothing staged for a second tap', async () => {
  const { caps, ig } = await started();
  caps.choose('ig:share'); await tick(); await tick();
  caps.choose('ig:recipient:0'); await tick(); await tick();
  caps.s.actionResult = { status: 'error', reason: 'dispatch_failed' };
  const result = await ig.confirmDeliberate();
  assert.equal(result.status, 'error');
  assert.equal(caps.s.sentTo, null);
  caps.s.actionResult = null;
  assert.equal(ig.getStatus().sendArmed, false);
  assert.equal((await ig.confirmDeliberate()).status, 'blocked');
  assert.equal(caps.s.sentTo, null);
});

test('send that cannot be confirmed is unverified and not repeated', async () => {
  const { caps, ig } = await started({ perRowSend: true });
  caps.choose('ig:share'); await tick(); await tick();
  caps.choose('ig:recipient:0'); await tick(); await tick();
  // Sent marker never appears: make the sheet hide the per-row text change.
  const original = caps.performNodeAction;
  caps.performNodeAction = async (req) => { const r = await original(req); caps.s.sentTo = null; return r; };
  const result = await ig.confirmDeliberate();
  assert.equal(result.status, 'unverified');
  assert.equal((await ig.confirmDeliberate()).status, 'blocked');
});

test('gaze scrolling goes through capabilities.scroll and is never a choice', async () => {
  const { caps, ig } = await started();
  assert.equal((await ig.scroll('down')).status, 'done');
  assert.deepEqual(caps.s.calls.filter((c) => c[0] === 'scroll'), [['scroll', 'down']]);
  assert.equal((await ig.scroll('sideways')).status, 'blocked');
  assert.ok(caps.s.shown.every((c) => !/scroll/i.test(c.id)));
  assert.ok(caps.s.shown.length <= 4);
});

test('back choice calls native back, not a click, and refreshes choices', async () => {
  const { caps, ig } = await started({ screen: 'sheet' });
  assert.equal((await ig.back()).status, 'done');
  assert.deepEqual(caps.s.calls.filter((c) => c[0] === 'back').length, 1);
  caps.choose('ig:back'); await tick(); await tick();
  assert.equal(ig.getStatus().lastResult.status, 'done');
});

test('onReset pauses, clears choices, forgets ids and ignores later choices until start()', async () => {
  const { caps, ig } = await started();
  const types = [];
  ig.subscribe((u) => types.push(u.type));
  caps.reset('targetChanged');
  await tick(); await tick();
  assert.equal(ig.getStatus().state, 'paused');
  assert.ok(types.includes('reset'));
  assert.deepEqual(caps.s.shown, []);
  caps.choose('ig:like'); await tick(); await tick();
  assert.equal(actions(caps).length, 0);
  assert.equal((await ig.scroll('down')).status, 'blocked');
  // After the user approves the app again, start() resumes from a fresh snapshot.
  assert.equal((await ig.start()).state, 'active');
  assert.ok(caps.s.shown.length > 0);
});

test('every reset event pauses the controller', async () => {
  for (const event of ['targetChanged', 'targetUnverified', 'targetDeclined', 'dismiss']) {
    const { caps, ig } = await started();
    caps.reset(event);
    await tick(); await tick();
    assert.equal(ig.getStatus().state, 'paused', event);
  }
});

test('a reset that arrives mid-action discards the action result and does not re-show choices', async () => {
  const { caps, ig } = await started();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const original = caps.performNodeAction;
  caps.performNodeAction = async (req) => { await gate; return original(req); };
  caps.choose('ig:like');
  await tick(); await tick();
  caps.reset('targetChanged');
  release();
  await tick(); await tick(); await tick();
  assert.equal(ig.getStatus().state, 'paused');
  assert.deepEqual(caps.s.shown, []);
});

test('choice events for the wrong package, unknown ids, or repeated taps do nothing extra', async () => {
  const { caps, ig } = await started();
  caps.choose('ig:not-shown'); await tick();
  caps.choose('like'); await tick(); // unprefixed ids are not ours
  assert.equal(actions(caps).length, 0);
  caps.choose('ig:like', { targetPackage: 'com.android.chrome' });
  await tick(); await tick();
  assert.equal(ig.getStatus().state, 'paused');
  assert.equal(actions(caps).length, 0);
  assert.deepEqual(caps.s.shown, []);
  const second = await started();
  second.caps.choose('ig:like'); second.caps.choose('ig:like');
  await tick(); await tick(); await tick();
  assert.equal(actions(second.caps).length, 1);
});

test('overlapping shell calls are refused while an action is in flight', async () => {
  const { caps, ig } = await started();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const original = caps.scroll;
  caps.scroll = async (d) => { await gate; return original(d); };
  const first = ig.scroll('down');
  await tick();
  assert.equal((await ig.scroll('up')).status, 'blocked');
  assert.equal((await ig.confirmDeliberate()).status, 'blocked');
  release();
  assert.equal((await first).status, 'done');
  assert.deepEqual(caps.s.calls.filter((c) => c[0] === 'scroll'), [['scroll', 'down']]);
});

test('stop removes listeners, clears choices and ignores later events; start can resume', async () => {
  const { caps, ig } = await started();
  assert.equal(caps.listenerCount(), 2);
  await ig.stop();
  assert.equal(caps.listenerCount(), 0);
  assert.equal(ig.getStatus().state, 'stopped');
  assert.deepEqual(caps.s.shown, []);
  caps.choose('ig:like'); await tick();
  assert.equal(actions(caps).length, 0);
  assert.equal((await ig.scroll('down')).status, 'blocked');
  assert.equal((await ig.refresh()).status, 'blocked');
  assert.equal((await ig.start()).state, 'active');
  assert.equal(caps.listenerCount(), 2);
  await ig.stop();
});

test('stop before start is harmless, and start twice does not duplicate listeners', async () => {
  const caps = fakeCaps();
  const ig = createInstagramNativeWorkflow(caps);
  await ig.stop();
  await ig.start(); await ig.start();
  assert.equal(caps.listenerCount(), 2);
  await ig.stop();
});

test('comments, follow and message text are not offered through the native controller either', async () => {
  const { caps, ig } = await started();
  const ids = caps.s.shown.map((c) => c.id).join(' ');
  assert.doesNotMatch(ids, /post-comment|follow|message|reply|type/);
  caps.choose('ig:post-comment'); caps.choose('ig:follow'); await tick(); await tick();
  assert.equal(actions(caps).length, 0);
  assert.equal(ig.getStatus().state, 'active');
});

test('the constructor requires a full capabilities object', () => {
  assert.throws(() => createInstagramNativeWorkflow({}), TypeError);
  assert.throws(() => createInstagramNativeWorkflow(null), TypeError);
  assert.throws(() => createInstagramNativeAdapter(null), TypeError);
});

test('truncated snapshots are reported to the shell', async () => {
  const { ig } = await started({ truncated: true });
  assert.equal(ig.getStatus().truncated, true);
});
