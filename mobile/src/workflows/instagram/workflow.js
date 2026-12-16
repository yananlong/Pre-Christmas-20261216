import { DEFAULT_SELECTORS } from './selectors.js';
import {
  inactiveReason, idOf, matches, findAll, isVisible, viewportOf,
  centerY, labelOf, isInside, likeState,
} from './snapshot.js';

export const INSTAGRAM_MAX_CHOICES = 4;
const RECIPIENTS_PER_PAGE_WITH_MORE = 3;
const ADAPTER_OK = new Set(['accepted', 'sent']);
const ADAPTER_KNOWN = new Set(['accepted', 'sent', 'blocked', 'stale', 'unsupported', 'error']);

/**
 * Adapter contract (injected; the real one wraps the shared native-actions API):
 *   getForegroundSnapshot(): Promise<Snapshot>           (see snapshot.js)
 *   performNodeAction({ id, action, observationId? }): Promise<{ status, reason? }>
 *       action is 'click'; status is 'accepted'|'sent' on success, otherwise
 *       'blocked'|'stale'|'unsupported'|'error'
 *   scroll(direction): Promise<{ status, reason? }>      direction 'up'|'down'
 *   back?(): Promise<{ status, reason? }>                optional system Back
 */

const blocked = (reason) => ({ status: 'blocked', reason });

function normalize(result) {
  if (!result || !ADAPTER_KNOWN.has(result.status)) {
    return { ok: false, status: 'error', reason: 'The native action service returned an unknown result; the outcome is unconfirmed.' };
  }
  return { ok: ADAPTER_OK.has(result.status), status: result.status, reason: result.reason };
}

/** Pick the one post action bar nearest the viewport centre; null if ambiguous. */
function pickFocusedLike(snapshot, sel, viewport) {
  const likes = findAll(snapshot, sel.like).filter((n) => isVisible(n, viewport));
  if (!likes.length) return null;
  const mid = (viewport.top + viewport.bottom) / 2;
  const ranked = likes.map((n) => ({ n, d: Math.abs(centerY(n) - mid) })).sort((a, b) => a.d - b.d);
  if (ranked.length > 1 && !(ranked[0].d * 2 <= ranked[1].d)) return null;
  return ranked[0].n;
}

function siblingOf(snapshot, like, spec, viewport) {
  const tol = Math.max(like.bounds.bottom - like.bounds.top, 1);
  const cands = findAll(snapshot, spec).filter((n) => isVisible(n, viewport));
  const sameParent = like.parentId !== undefined && like.parentId !== null;
  const hits = cands.filter((n) => (sameParent
    ? String(n.parentId) === String(like.parentId)
    : Math.abs(centerY(n) - centerY(like)) <= tol));
  return hits.length === 1 ? hits[0] : null;
}

function authorFor(snapshot, like, sel, viewport) {
  const above = findAll(snapshot, sel.author)
    .filter((n) => isVisible(n, viewport) && centerY(n) <= centerY(like) && labelOf(n))
    .sort((a, b) => centerY(b) - centerY(a));
  return above.length ? labelOf(above[0]) : null;
}

export function detectScreen(snapshot, sel) {
  if (findAll(snapshot, sel.recipientRow).length || findAll(snapshot, sel.globalSend).length) return 'share-sheet';
  if (findAll(snapshot, sel.commentsScreen).length) return 'comments';
  return 'feed';
}

function recipientsOf(snapshot, sel, viewport) {
  return findAll(snapshot, sel.recipientRow)
    .filter((r) => isVisible(r, viewport))
    .sort((a, b) => a.bounds.top - b.bounds.top)
    .map((row) => {
      const nameNode = snapshot.nodes.find((n) => matches(n, sel.recipientName) && isInside(snapshot, n, row));
      const label = (nameNode && labelOf(nameNode)) || labelOf(row);
      const own = snapshot.nodes.find((n) => matches(n, sel.recipientSend) && isInside(snapshot, n, row));
      return { row, label, rowSend: own || null };
    })
    .filter((r) => r.label);
}

/**
 * Create the Instagram workflow. All device access goes through `adapter`.
 * Options: { adapter, selectors?, headMotion? }.
 */
export function createInstagramWorkflow({ adapter, selectors = {}, headMotion = false } = {}) {
  const sel = { ...DEFAULT_SELECTORS, ...selectors };
  const state = { mode: 'browsing', pending: null, page: 0, postLabel: null, headMotion: !!headMotion, calibrated: !headMotion, busy: false };

  const resetNav = () => { state.mode = 'browsing'; state.pending = null; state.page = 0; state.postLabel = null; };

  async function snap() {
    if (!adapter || typeof adapter.getForegroundSnapshot !== 'function') return null;
    try { return await adapter.getForegroundSnapshot(); } catch { return null; }
  }

  /** Align internal mode with the live UI; the screen is the source of truth. */
  function resync(snapshot) {
    const screen = detectScreen(snapshot, sel);
    const expected = { browsing: 'feed', comments: 'comments', recipients: 'share-sheet', confirm: 'share-sheet' }[state.mode];
    if (screen !== expected) {
      resetNav();
      state.mode = { feed: 'browsing', comments: 'comments', 'share-sheet': 'recipients' }[screen];
    }
    if (state.mode === 'confirm') {
      const still = recipientsOf(snapshot, sel, viewportOf(snapshot)).some((r) => idOf(r.row) === state.pending.rowId && r.label === state.pending.label);
      if (!still) { state.pending = null; state.mode = 'recipients'; }
    }
  }

  function choice(id, label, extra = {}) {
    return { id, label, ...extra };
  }

  function buildChoices(snapshot) {
    const viewport = viewportOf(snapshot);
    const out = [];
    const back = choice('back', 'Back');
    if (!viewport) return [back];
    if (state.mode === 'browsing') {
      const like = pickFocusedLike(snapshot, sel, viewport);
      if (like) {
        const author = authorFor(snapshot, like, sel, viewport);
        const who = author ? ` (${author})` : '';
        const st = likeState(like);
        out.push(choice('like', st === 'liked' ? `Liked${who}` : `Like${who}`, { token: `like:${idOf(like)}`, targetId: idOf(like) }));
        const comment = siblingOf(snapshot, like, sel.comment, viewport);
        if (comment) out.push(choice('open-comments', 'Comments', { token: `comments:${idOf(comment)}`, targetId: idOf(comment) }));
        const share = siblingOf(snapshot, like, sel.share, viewport);
        if (share) out.push(choice('share', 'Share', { token: `share:${idOf(share)}`, targetId: idOf(share), postLabel: author }));
      }
      out.push(back);
    } else if (state.mode === 'comments') {
      const rows = findAll(snapshot, sel.commentRow).filter((r) => isVisible(r, viewport)).sort((a, b) => a.bounds.top - b.bounds.top);
      for (const row of rows) {
        const heart = snapshot.nodes.find((n) => matches(n, sel.commentLike) && isVisible(n, viewport) && isInside(snapshot, n, row));
        if (!heart) continue;
        const who = labelOf(row).slice(0, 40);
        out.push(choice('like-comment', who ? `Like comment: ${who}` : 'Like comment', { token: `like-comment:${idOf(heart)}:${labelOf(row)}`, targetId: idOf(heart) }));
        break; // first fully visible comment is the focus candidate
      }
      out.push(back);
    } else if (state.mode === 'recipients') {
      const all = recipientsOf(snapshot, sel, viewport);
      const paged = all.length > INSTAGRAM_MAX_CHOICES;
      const size = paged ? RECIPIENTS_PER_PAGE_WITH_MORE : INSTAGRAM_MAX_CHOICES;
      const pages = Math.max(1, Math.ceil(all.length / size));
      state.page = Math.min(state.page, pages - 1);
      all.slice(state.page * size, state.page * size + size).forEach((r, i) => {
        out.push(choice(`recipient:${i}`, r.label, { token: `recipient:${idOf(r.row)}:${r.label}`, targetId: idOf(r.row), recipientLabel: r.label }));
      });
      if (paged) out.push(choice('more-recipients', 'More friends'));
    } else if (state.mode === 'confirm') {
      out.push(choice('send', `Send to ${state.pending.label}`, { token: `send:${state.pending.rowId}:${state.pending.label}`, targetId: state.pending.rowId }));
      out.push(back, choice('cancel', 'Cancel'));
    }
    return out.slice(0, INSTAGRAM_MAX_CHOICES);
  }

  function controls() {
    return { headMotion: state.headMotion, headMotionCalibrated: state.calibrated, tiltBackActive: state.headMotion && state.calibrated };
  }

  /** Current screen description for the overlay. Never more than four choices. */
  async function getView() {
    const snapshot = await snap();
    const reason = inactiveReason(snapshot);
    if (reason) { resetNav(); return { active: false, reason, choices: [], controls: controls() }; }
    resync(snapshot);
    const choices = buildChoices(snapshot).map(({ targetId, ...c }) => c);
    const view = { active: true, mode: state.mode, choices, controls: controls() };
    if (state.mode === 'confirm') view.confirmation = { recipient: state.pending.label, post: state.pending.postLabel || 'the original post' };
    return view;
  }

  async function act(id, action = 'click') {
    let res;
    try { res = await adapter.performNodeAction({ id, action }); } catch {
      return { ok: false, status: 'error', reason: 'Android could not send the action; its outcome is unknown.' };
    }
    return normalize(res);
  }

  async function doBack(snapshot) {
    if (state.mode === 'confirm') { state.pending = null; state.mode = 'recipients'; return { status: 'done', mode: state.mode, message: 'Back to recipients.' }; }
    if (state.mode === 'recipients' && state.page > 0) { state.page -= 1; return { status: 'done', mode: state.mode, message: 'Previous recipients.' }; }
    let r;
    if (typeof adapter.back === 'function') {
      try { r = normalize(await adapter.back()); } catch { r = { ok: false, status: 'error', reason: 'Android could not send Back; its outcome is unknown.' }; }
    } else {
      const node = snapshot.nodes.find((n) => matches(n, sel.backNode) && isVisible(n, viewportOf(snapshot)));
      if (!node) return { status: 'unsupported', reason: 'Back is not available on this Instagram screen.' };
      r = await act(idOf(node));
    }
    if (!r.ok) return { status: r.status, reason: r.reason || 'Android did not accept Back.' };
    resetNav();
    return { status: 'done', message: 'Back was sent. Wink Wink, Nudge Nudge re-reads the screen before the next action.' };
  }

  async function verifiedLikeState(targetId) {
    const after = await snap();
    if (inactiveReason(after)) return 'unknown';
    const node = after.nodes.find((n) => idOf(n) === targetId && matches(n, sel.like));
    return node ? likeState(node) : 'unknown';
  }

  async function doChoose(event, snapshot) {
    const view = buildChoices(snapshot);
    const chosen = view.find((c) => c.id === event.id) || (event.id === 'back' ? { id: 'back' } : null);
    if (!chosen) return blocked('That Instagram action is not available on the current screen.');
    if (chosen.targetId && event.token !== chosen.token) {
      return { status: 'stale', reason: 'The screen changed since that choice was shown; nothing was done.' };
    }
    switch (chosen.id) {
      case 'back': return doBack(snapshot);
      case 'cancel': resetNav(); return { status: 'done', mode: state.mode, message: 'Share cancelled; nothing was sent.' };
      case 'more-recipients': {
        const all = recipientsOf(snapshot, sel, viewportOf(snapshot));
        const pages = Math.ceil(all.length / RECIPIENTS_PER_PAGE_WITH_MORE);
        state.page = (state.page + 1) % pages;
        return { status: 'done', mode: state.mode, message: 'Showing more friends.' };
      }
      case 'like': {
        const node = snapshot.nodes.find((n) => idOf(n) === chosen.targetId);
        const st = likeState(node);
        if (st === 'liked') return { status: 'noop', message: 'Already liked; left unchanged.' };
        if (st !== 'unliked') return blocked('Wink Wink, Nudge Nudge cannot tell whether this post is already liked, so it did nothing.');
        const r = await act(chosen.targetId);
        if (!r.ok) return { status: r.status, reason: r.reason || 'Android did not accept the like.' };
        const after = await verifiedLikeState(chosen.targetId);
        return after === 'liked'
          ? { status: 'done', message: 'Post liked.' }
          : { status: 'unverified', message: 'Like was sent but Wink Wink, Nudge Nudge could not confirm it. Check Instagram; it will not retry automatically.' };
      }
      case 'like-comment': {
        const node = snapshot.nodes.find((n) => idOf(n) === chosen.targetId);
        const st = likeState(node);
        if (st === 'liked') return { status: 'noop', message: 'Comment already liked; left unchanged.' };
        if (st !== 'unliked') return blocked('Wink Wink, Nudge Nudge cannot tell whether this comment is already liked, so it did nothing.');
        const r = await act(chosen.targetId);
        if (!r.ok) return { status: r.status, reason: r.reason || 'Android did not accept the like.' };
        const after = await snap();
        const n2 = !inactiveReason(after) && after.nodes.find((n) => idOf(n) === chosen.targetId);
        return n2 && likeState(n2) === 'liked'
          ? { status: 'done', message: 'Comment liked.' }
          : { status: 'unverified', message: 'Like was sent but Wink Wink, Nudge Nudge could not confirm it. It will not retry automatically.' };
      }
      case 'open-comments': {
        const r = await act(chosen.targetId);
        if (!r.ok) return { status: r.status, reason: r.reason || 'Android did not accept the action.' };
        return afterOpen('comments', 'comments', 'Comments opened.');
      }
      case 'share': {
        state.postLabel = chosen.postLabel || null;
        const r = await act(chosen.targetId);
        if (!r.ok) return { status: r.status, reason: r.reason || 'Android did not accept the action.' };
        return afterOpen('share-sheet', 'recipients', 'Choose a friend. Nothing is sent until you confirm.');
      }
      case 'send': return doSend(event, snapshot);
      default:
        if (chosen.id.startsWith('recipient:')) {
          // Staging a recipient clicks nothing on the device.
          state.pending = { rowId: chosen.targetId, label: chosen.recipientLabel, postLabel: state.postLabel };
          state.mode = 'confirm';
          return { status: 'done', mode: 'confirm', message: `Confirm sending to ${chosen.recipientLabel}.` };
        }
        return blocked('That Instagram action is not available.');
    }
  }

  async function afterOpen(expectedScreen, mode, message) {
    const after = await snap();
    if (inactiveReason(after) || detectScreen(after, sel) !== expectedScreen) {
      resetNav();
      return { status: 'unverified', message: 'The action was sent but Wink Wink, Nudge Nudge could not confirm the new screen.' };
    }
    state.mode = mode; state.pending = null; state.page = 0;
    return { status: 'done', mode, message };
  }

  async function doSend(event, snapshot) {
    if (event.deliberate !== true) return blocked('Sending needs a deliberate confirmation (long blink on Send).');
    const p = state.pending;
    const rec = recipientsOf(snapshot, sel, viewportOf(snapshot)).find((r) => idOf(r.row) === p.rowId && r.label === p.label);
    if (!rec) { state.pending = null; state.mode = 'recipients'; return { status: 'stale', reason: 'The recipient is no longer on screen; nothing was sent.' }; }
    let sendId;
    if (rec.rowSend) {
      sendId = idOf(rec.rowSend);
    } else {
      const global = snapshot.nodes.find((n) => matches(n, sel.globalSend) && isVisible(n, viewportOf(snapshot)));
      if (!global) return blocked('Wink Wink, Nudge Nudge cannot find the Send button, so nothing was sent.');
      const sel1 = await act(idOf(rec.row));
      if (!sel1.ok) return { status: sel1.status, reason: sel1.reason || 'Could not select the recipient; nothing was sent.' };
      const mid = await snap();
      const row2 = !inactiveReason(mid) && mid.nodes.find((n) => idOf(n) === idOf(rec.row));
      if (!row2 || !(row2.checked === true || row2.selected === true)) {
        return blocked('Wink Wink, Nudge Nudge could not confirm the recipient was selected, so nothing was sent.');
      }
      const g2 = mid.nodes.find((n) => matches(n, sel.globalSend));
      if (!g2) return blocked('Wink Wink, Nudge Nudge cannot find the Send button, so nothing was sent.');
      sendId = idOf(g2);
    }
    const r = await act(sendId);
    if (!r.ok) return { status: r.status, reason: r.reason || 'Android did not accept Send; nothing was confirmed as sent.' };
    // The click was dispatched: never auto-retry from here on, whatever the outcome.
    state.pending = null; state.mode = 'recipients';
    const after = await snap();
    const sent = !inactiveReason(after) && after.nodes.some((n) => matches(n, sel.sentMarker));
    return sent
      ? { status: 'done', message: `Sent to ${p.label}.` }
      : { status: 'unverified', message: `Send was dispatched to ${p.label} but could not be confirmed. Check Instagram; it will not resend automatically.` };
  }

  /** Handle one overlay event. One action at a time; overlapping events are refused. */
  async function handleEvent(event) {
    if (!event || typeof event !== 'object') return blocked('Instagram did not receive a valid control action.');
    if (event.type === 'app-changed') { resetNav(); return blocked('Instagram controls are paused after an app switch.'); }
    if (event.type === 'toggle-head-motion') {
      state.headMotion = !state.headMotion;
      state.calibrated = false;
      if (!state.headMotion) state.calibrated = true;
      return { status: 'done', controls: controls(), message: state.headMotion ? 'Head motion on; calibrating neutral position.' : 'Head motion off; gaze and blink controls remain available.' };
    }
    if (event.type === 'head-calibrated') {
      if (state.headMotion) state.calibrated = true;
      return { status: 'done', controls: controls() };
    }
    if (state.busy) return blocked('Another Instagram action is still in progress.');
    state.busy = true;
    try {
      const snapshot = await snap();
      const reason = inactiveReason(snapshot);
      if (reason) { resetNav(); return blocked(reason); }
      resync(snapshot);
      switch (event.type) {
        case 'back': return await doBack(snapshot);
        case 'head-tilt':
          if (!state.headMotion) return blocked('Head motion is off; use the Back control.');
          if (!state.calibrated) return blocked('Head motion is still calibrating.');
          return await doBack(snapshot);
        case 'gaze-scroll': {
          if (state.mode === 'confirm') return blocked('Scrolling is paused while you confirm sending.');
          if (event.direction !== 'up' && event.direction !== 'down') return blocked('Scrolling needs a clear up or down gaze action.');
          if (typeof adapter.scroll !== 'function') return { status: 'unsupported', reason: 'Scrolling is unavailable.' };
          let r;
          try { r = normalize(await adapter.scroll(event.direction)); } catch { return { status: 'error', reason: 'Android could not scroll; the outcome is unknown.' }; }
          if (!r.ok) return { status: r.status, reason: r.reason || 'Android did not accept the scroll.' };
          state.page = 0;
          return { status: 'done', message: 'Scrolled. Choices refresh for the new screen.' };
        }
        case 'choose': return await doChoose(event, snapshot);
        default: return blocked('That Instagram action is not available.');
      }
    } finally {
      state.busy = false;
    }
  }

  return { getView, handleEvent, getState: () => ({ mode: state.mode, headMotion: state.headMotion }) };
}

