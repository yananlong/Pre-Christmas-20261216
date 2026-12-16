import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createInstagramWorkflow, INSTAGRAM_MAX_CHOICES, INSTAGRAM_PACKAGE_NAME } from '../src/workflows/instagram/index.js';

const VP = { left: 0, top: 0, right: 1000, bottom: 2000 };
const b = (top, bottom = top + 100, left = 0, right = 1000) => ({ left, top, right, bottom });
const n = (id, o) => ({ id, visibleToUser: true, clickable: true, ...o });

/** Small stateful fake of Instagram + the native adapter. */
function fake(init = {}) {
  const s = {
    pkg: INSTAGRAM_PACKAGE_NAME, screen: 'feed', liked: false, commentLiked: false,
    recipients: ['ana', 'bo', 'cy'], sentTo: null, globalSend: false, selectedRow: null,
    ignoreLike: false, ignoreSend: false, calls: [], gen: 1, scrolls: [], ...init,
  };
  const snapshot = () => {
    const nodes = [];
    if (s.screen === 'feed') {
      nodes.push(
        n('author', { viewId: 'com.instagram.android:id/row_feed_photo_profile_name', text: 'alice', bounds: b(700, 760), clickable: false }),
        n('like', { viewId: 'row_feed_button_like', contentDescription: s.liked ? 'Liked' : 'Like', bounds: b(900), parentId: 'bar' }),
        n('comment', { viewId: 'row_feed_button_comment', contentDescription: 'Comment', bounds: b(900), parentId: 'bar' }),
        n('share', { viewId: 'row_feed_button_share', contentDescription: 'Send post', bounds: b(900), parentId: 'bar' }));
    } else if (s.screen === 'comments') {
      nodes.push(
        n('composer', { viewId: 'layout_comment_thread_edittext', bounds: b(1900, 2000) }),
        n('row1', { viewId: 'row_comment_textview_layout', text: 'bob: nice', bounds: b(300, 500), parentId: 'list' }),
        n('h1', { viewId: 'row_comment_like_button', contentDescription: s.commentLiked ? 'Liked' : 'Like', bounds: b(350, 450), parentId: 'row1' }),
        n('row2', { viewId: 'row_comment_textview_layout', text: 'cy: wow', bounds: b(500, 700), parentId: 'list' }),
        n('h2', { viewId: 'row_comment_like_button', contentDescription: 'Like', bounds: b(550, 650), parentId: 'row2' }),
        n('x', { contentDescription: 'Back', bounds: b(0, 100) }));
    } else if (s.screen === 'sheet') {
      s.recipients.forEach((name, i) => {
        const id = `r${i}`;
        nodes.push(n(id, { viewId: 'row_user_container_base', bounds: b(300 + i * 150, 440 + i * 150), checked: s.selectedRow === id, parentId: 'sheet' }),
          n(`${id}n`, { viewId: 'row_user_primary_name', text: name, bounds: b(310 + i * 150, 350 + i * 150), parentId: id }));
      });
      if (s.globalSend) nodes.push(n('gsend', { viewId: 'direct_share_sheet_send_button', text: 'Send', bounds: b(1800, 1900) }));
      if (s.sentTo) nodes.push(n('sent', { text: 'Sent', bounds: b(1700, 1750), clickable: false }));
    }
    return { packageName: s.pkg, observationId: String(s.gen), validity: 'RECENT_PACKAGE_EVENT', viewport: VP, nodes };
  };
  const adapter = {
    getForegroundSnapshot: async () => snapshot(),
    performNodeAction: async ({ id, action }) => {
      s.calls.push(['click', id]);
      if (action !== 'click') return { status: 'unsupported' };
      if (id === 'like' && !s.ignoreLike) s.liked = true;
      if (id === 'h1') s.commentLiked = true;
      if (id === 'comment') s.screen = 'comments';
      if (id === 'share') s.screen = 'sheet';
      if (id.startsWith('r') && s.screen === 'sheet') s.selectedRow = id;
      if (id === 'gsend' && !s.ignoreSend) s.sentTo = s.selectedRow;
      return { status: 'accepted' };
    },
    scroll: async (d) => { s.scrolls.push(d); s.calls.push(['scroll', d]); return { status: 'accepted' }; },
    back: async () => { s.calls.push(['back']); s.screen = s.screen === 'comments' || s.screen === 'sheet' ? 'feed' : 'feed'; return { status: 'accepted' }; },
  };
  return { s, adapter, wf: createInstagramWorkflow({ adapter, ...(init.opts || {}) }) };
}
const choose = (view, id, extra = {}) => ({ type: 'choose', id, token: view.choices.find((c) => c.id === id)?.token, ...extra });
const clicks = (s) => s.calls.filter((c) => c[0] === 'click');

test('inactive and fail-closed when Instagram is not foreground', async () => {
  const { s, wf } = fake({ pkg: 'com.android.chrome' });
  const v = await wf.getView();
  assert.equal(v.active, false);
  assert.deepEqual(v.choices, []);
  for (const e of [{ type: 'gaze-scroll', direction: 'down' }, { type: 'back' }, { type: 'choose', id: 'like' }]) {
    assert.equal((await wf.handleEvent(e)).status, 'blocked');
  }
  assert.deepEqual(s.calls, []);
});

test('inactive when snapshot is stale, unapproved, unreadable, or adapter throws', async () => {
  for (const patch of [{ stale: true }, { approvedPackage: 'com.other' }, { validity: 'STALE' }, { nodes: undefined }]) {
    const wf = createInstagramWorkflow({ adapter: { getForegroundSnapshot: async () => ({ packageName: INSTAGRAM_PACKAGE_NAME, nodes: [], ...patch }) } });
    assert.equal((await wf.getView()).active, false, JSON.stringify(patch));
  }
  const wf = createInstagramWorkflow({ adapter: { getForegroundSnapshot: async () => { throw new Error('x'); } } });
  assert.equal((await wf.getView()).active, false);
  assert.equal((await createInstagramWorkflow({}).getView()).active, false);
});

test('browsing shows at most four choices: Like, Comments, Share, Back', async () => {
  const { wf } = fake();
  const v = await wf.getView();
  assert.deepEqual(v.choices.map((c) => c.id), ['like', 'open-comments', 'share', 'back']);
  assert.ok(v.choices.length <= INSTAGRAM_MAX_CHOICES);
  assert.match(v.choices[0].label, /alice/);
});

test('gaze scrolling is separate from choices and uses adapter.scroll', async () => {
  const { s, wf } = fake();
  assert.equal((await wf.handleEvent({ type: 'gaze-scroll', direction: 'down' })).status, 'done');
  assert.equal((await wf.handleEvent({ type: 'gaze-scroll', direction: 'sideways' })).status, 'blocked');
  assert.deepEqual(s.scrolls, ['down']);
  assert.equal((await wf.getView()).choices.some((c) => /scroll/i.test(c.id)), false);
});

test('like is idempotent and verified; never toggles off', async () => {
  const { s, wf } = fake();
  let v = await wf.getView();
  const r = await wf.handleEvent(choose(v, 'like'));
  assert.equal(r.status, 'done');
  assert.equal(s.liked, true);
  v = await wf.getView();
  const again = await wf.handleEvent(choose(v, 'like'));
  assert.equal(again.status, 'noop');
  assert.deepEqual(clicks(s), [['click', 'like']]);
});

test('like with unverifiable result reports unverified and does not retry', async () => {
  const { s, wf } = fake({ ignoreLike: true });
  const v = await wf.getView();
  assert.equal((await wf.handleEvent(choose(v, 'like'))).status, 'unverified');
  assert.equal(clicks(s).length, 1);
});

test('like refuses when like state is unknown', async () => {
  const { s, wf, adapter } = fake();
  const orig = adapter.getForegroundSnapshot;
  adapter.getForegroundSnapshot = async () => {
    const sn = await orig();
    sn.nodes.find((x) => x.id === 'like').contentDescription = 'Heart';
    sn.nodes.find((x) => x.id === 'like').viewId = 'row_feed_button_like';
    return sn;
  };
  const v = await wf.getView();
  assert.equal((await wf.handleEvent(choose(v, 'like'))).status, 'blocked');
  assert.deepEqual(clicks(s), []);
});

test('stale or missing choice token is rejected without touching the device', async () => {
  const { s, wf } = fake();
  const v = await wf.getView();
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'like' })).status, 'stale');
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'like', token: 'like:other' })).status, 'stale');
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'bogus', token: v.choices[0].token })).status, 'blocked');
  assert.deepEqual(clicks(s), []);
});

test('ambiguous post (two action bars near centre) offers no content choices', async () => {
  const { adapter, wf } = fake();
  const orig = adapter.getForegroundSnapshot;
  adapter.getForegroundSnapshot = async () => {
    const sn = await orig();
    sn.nodes.push(n('like2', { viewId: 'row_feed_button_like', contentDescription: 'Like', bounds: b(1000) }));
    return sn;
  };
  const v = await wf.getView();
  assert.deepEqual(v.choices.map((c) => c.id), ['back']);
});

test('comments: open, like focused comment once, scroll, back closes', async () => {
  const { s, wf } = fake();
  let v = await wf.getView();
  assert.equal((await wf.handleEvent(choose(v, 'open-comments'))).mode, 'comments');
  v = await wf.getView();
  assert.deepEqual(v.choices.map((c) => c.id), ['like-comment', 'back']);
  assert.match(v.choices[0].label, /bob/);
  assert.equal((await wf.handleEvent(choose(v, 'like-comment'))).status, 'done');
  assert.equal(s.liked, false); // post like untouched
  v = await wf.getView();
  assert.equal((await wf.handleEvent(choose(v, 'like-comment'))).status, 'noop');
  assert.equal((await wf.handleEvent({ type: 'gaze-scroll', direction: 'down' })).status, 'done');
  assert.equal((await wf.handleEvent({ type: 'back' })).status, 'done');
  assert.equal(s.screen, 'feed');
  assert.equal((await wf.getView()).mode, 'browsing');
});

test('share needs recipient staging, a confirmation view, and a deliberate Send', async () => {
  const { s, wf } = fake({ globalSend: true });
  let v = await wf.getView();
  assert.equal((await wf.handleEvent(choose(v, 'share'))).mode, 'recipients');
  v = await wf.getView();
  assert.deepEqual(v.choices.map((c) => c.label), ['ana', 'bo', 'cy']);
  assert.equal((await wf.handleEvent(choose(v, 'recipient:1'))).mode, 'confirm');
  assert.deepEqual(clicks(s), [['click', 'share']]); // choosing a recipient sends nothing
  v = await wf.getView();
  assert.deepEqual(v.choices.map((c) => c.id), ['send', 'back', 'cancel']);
  assert.deepEqual(v.confirmation, { recipient: 'bo', post: 'alice' });
  // No deliberate flag: refused.
  assert.equal((await wf.handleEvent(choose(v, 'send'))).status, 'blocked');
  assert.equal(s.sentTo, null);
  const r = await wf.handleEvent(choose(v, 'send', { deliberate: true }));
  assert.equal(r.status, 'done');
  assert.equal(s.sentTo, 'r1');
  assert.equal((await wf.getView()).mode, 'recipients');
});

test('send with unverifiable outcome is unverified and cannot be repeated', async () => {
  const { s, wf } = fake({ globalSend: true, ignoreSend: true });
  let v = await wf.getView();
  await wf.handleEvent(choose(v, 'share'));
  v = await wf.getView();
  await wf.handleEvent(choose(v, 'recipient:0'));
  v = await wf.getView();
  const r = await wf.handleEvent(choose(v, 'send', { deliberate: true }));
  assert.equal(r.status, 'unverified');
  const before = clicks(s).length;
  const again = await wf.handleEvent({ type: 'choose', id: 'send', token: v.choices[0].token, deliberate: true });
  assert.notEqual(again.status, 'done');
  assert.equal(clicks(s).length, before);
});

test('send is blocked when recipient disappears or the share sheet closes', async () => {
  const { s, wf } = fake({ globalSend: true });
  let v = await wf.getView();
  await wf.handleEvent(choose(v, 'share'));
  v = await wf.getView();
  await wf.handleEvent(choose(v, 'recipient:0'));
  v = await wf.getView();
  s.recipients = ['zed', 'bo', 'cy']; // UI changed under us
  const r = await wf.handleEvent(choose(v, 'send', { deliberate: true }));
  assert.equal(r.status, 'blocked');
  assert.equal(s.sentTo, null);
  s.screen = 'feed';
  assert.equal((await wf.getView()).mode, 'browsing');
  assert.equal((await wf.handleEvent({ type: 'choose', id: 'send', token: 'x', deliberate: true })).status, 'blocked');
  assert.equal(s.sentTo, null);
});

test('global-send path refuses when row selection cannot be confirmed', async () => {
  const { s, wf, adapter } = fake({ globalSend: true });
  let v = await wf.getView();
  await wf.handleEvent(choose(v, 'share'));
  v = await wf.getView();
  await wf.handleEvent(choose(v, 'recipient:0'));
  v = await wf.getView();
  const orig = adapter.performNodeAction;
  adapter.performNodeAction = async (a) => (a.id.startsWith('r') ? { status: 'accepted' } : orig(a));
  const r = await wf.handleEvent(choose(v, 'send', { deliberate: true }));
  assert.equal(r.status, 'blocked');
  assert.equal(s.sentTo, null);
});

test('per-row Send button is used when the sheet provides one', async () => {
  const { s, wf, adapter } = fake();
  const orig = adapter.getForegroundSnapshot;
  adapter.getForegroundSnapshot = async () => {
    const sn = await orig();
    if (s.screen === 'sheet') sn.nodes.push(n('rs0', { viewId: 'row_user_send_button', text: 'Send', bounds: b(320, 360, 800, 990), parentId: 'r0' }));
    return sn;
  };
  const perform = adapter.performNodeAction;
  adapter.performNodeAction = async (a) => { if (a.id === 'rs0') { s.calls.push(['click', 'rs0']); s.sentTo = 'r0'; return { status: 'accepted' }; } return perform(a); };
  let v = await wf.getView();
  await wf.handleEvent(choose(v, 'share'));
  v = await wf.getView();
  await wf.handleEvent(choose(v, 'recipient:0'));
  v = await wf.getView();
  assert.equal((await wf.handleEvent(choose(v, 'send', { deliberate: true }))).status, 'done');
  assert.deepEqual(clicks(s).map((c) => c[1]), ['share', 'rs0']);
});

test('back and cancel in the share flow never send', async () => {
  const { s, wf } = fake({ globalSend: true });
  let v = await wf.getView();
  await wf.handleEvent(choose(v, 'share'));
  v = await wf.getView();
  await wf.handleEvent(choose(v, 'recipient:2'));
  assert.equal((await wf.handleEvent({ type: 'back' })).mode, 'recipients');
  v = await wf.getView();
  await wf.handleEvent(choose(v, 'recipient:2'));
  v = await wf.getView();
  assert.equal((await wf.handleEvent(choose(v, 'cancel'))).status, 'done');
  assert.equal(s.sentTo, null);
  assert.equal(s.selectedRow, null);
  assert.deepEqual(clicks(s), [['click', 'share']]);
});

test('recipient lists of five or more page with More friends, still max four choices', async () => {
  const { wf } = fake({ recipients: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] });
  let v = await wf.getView();
  await wf.handleEvent(choose(v, 'share'));
  v = await wf.getView();
  assert.deepEqual(v.choices.map((c) => c.id), ['recipient:0', 'recipient:1', 'recipient:2', 'more-recipients']);
  await wf.handleEvent({ type: 'choose', id: 'more-recipients' });
  v = await wf.getView();
  assert.deepEqual(v.choices.map((c) => c.label), ['d', 'e', 'f', 'More friends']);
  await wf.handleEvent({ type: 'choose', id: 'more-recipients' });
  await wf.handleEvent({ type: 'choose', id: 'more-recipients' });
  assert.equal((await wf.getView()).choices[0].label, 'a');
  for (const c of (await wf.getView()).choices) assert.ok(c.label);
});

test('head motion toggle: tilt is ignored when off, needs calibration when on, never navigates', async () => {
  const { s, wf } = fake();
  let v = await wf.getView();
  await wf.handleEvent(choose(v, 'open-comments'));
  assert.equal(v.controls.headMotion, false);
  assert.equal((await wf.handleEvent({ type: 'head-tilt' })).status, 'blocked');
  assert.equal(s.screen, 'comments');
  const t = await wf.handleEvent({ type: 'toggle-head-motion' });
  assert.equal(t.controls.headMotion, true);
  assert.equal(s.screen, 'comments'); // toggling does not navigate
  assert.equal((await wf.handleEvent({ type: 'head-tilt' })).status, 'blocked'); // uncalibrated
  await wf.handleEvent({ type: 'head-calibrated' });
  assert.equal((await wf.handleEvent({ type: 'head-tilt' })).status, 'done');
  assert.equal(s.screen, 'feed');
  await wf.handleEvent({ type: 'toggle-head-motion' });
  assert.equal((await wf.getView()).controls.headMotion, false);
});

test('non-head mode offers the same actions as head mode via gaze and blink choices', async () => {
  const off = fake();
  const on = fake({ opts: { headMotion: true } });
  assert.deepEqual((await off.wf.getView()).choices.map((c) => c.id), (await on.wf.getView()).choices.map((c) => c.id));
  assert.equal((await off.wf.handleEvent({ type: 'back' })).status, 'done');
});

test('app switch or leaving Instagram resets share state', async () => {
  const { s, wf } = fake({ globalSend: true });
  let v = await wf.getView();
  await wf.handleEvent(choose(v, 'share'));
  v = await wf.getView();
  await wf.handleEvent(choose(v, 'recipient:0'));
  assert.equal((await wf.handleEvent({ type: 'app-changed' })).status, 'blocked');
  assert.equal(wf.getState().mode, 'browsing');
  s.pkg = 'com.android.chrome';
  assert.equal((await wf.handleEvent({ type: 'back' })).status, 'blocked');
});

test('out-of-scope actions (post comment, follow, DM text) are unavailable', async () => {
  const { s, wf } = fake();
  const v = await wf.getView();
  for (const id of ['post-comment', 'follow', 'unfollow', 'send-message']) {
    assert.equal((await wf.handleEvent({ type: 'choose', id, token: 'x' })).status, 'blocked');
  }
  assert.deepEqual(clicks(s), []);
  assert.ok(v.choices.every((c) => !/follow|post comment/i.test(c.label)));
});

test('overlapping events are refused while an action is in flight', async () => {
  const { s, wf, adapter } = fake();
  const v = await wf.getView();
  let release;
  const gate = new Promise((r) => { release = r; });
  const orig = adapter.performNodeAction;
  adapter.performNodeAction = async (a) => { await gate; return orig(a); };
  const first = wf.handleEvent(choose(v, 'like'));
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await wf.handleEvent({ type: 'gaze-scroll', direction: 'down' })).status, 'blocked');
  release();
  assert.equal((await first).status, 'done');
  assert.deepEqual(s.scrolls, []);
});

test('adapter rejections, unknown results and exceptions are surfaced, not treated as success', async () => {
  for (const [res, expected] of [[{ status: 'stale' }, 'stale'], [{ status: 'weird' }, 'error'], [undefined, 'error'], ['throw', 'error']]) {
    const { adapter, wf } = fake();
    const v = await wf.getView();
    adapter.performNodeAction = async () => { if (res === 'throw') throw new Error('x'); return res; };
    assert.equal((await wf.handleEvent(choose(v, 'open-comments'))).status, expected);
  }
});

test('back falls back to an on-screen Back node when the adapter has no back()', async () => {
  const { s, wf, adapter } = fake({ screen: 'comments' });
  delete adapter.back;
  assert.equal((await wf.handleEvent({ type: 'back' })).status, 'done');
  assert.deepEqual(clicks(s), [['click', 'x']]);
  const f = fake();
  delete f.adapter.back;
  assert.equal((await f.wf.handleEvent({ type: 'back' })).status, 'unsupported');
});
