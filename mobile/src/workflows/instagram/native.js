/**
 * Glue between the Instagram workflow (workflow.js) and the real native capabilities API
 * (../capabilities.js, created from registerPlugin('EyeNavOverlay')).
 *
 *   const ig = createInstagramNativeWorkflow(createCapabilities(registerPlugin('EyeNavOverlay')));
 *   await ig.start();                 // reads the screen, shows at most four choices
 *   ig.subscribe((update) => ...);    // view / result / paused / reset / stopped
 *   ig.scroll('down');                // gaze scrolling: separate from the choices
 *   ig.confirmDeliberate();           // the ONLY way to send a shared post
 *   await ig.stop();
 *
 * Two layers, both plain JavaScript (no React, no Capacitor) so they run under `node --test`:
 *  - createInstagramNativeAdapter: translates native results and nodes into what the workflow
 *    expects (status ok -> accepted, `description` -> `contentDescription`, per-snapshot node
 *    ids -> ids that stay stable across snapshots) and refuses to act unless the last snapshot
 *    was Instagram.
 *  - createInstagramNativeWorkflow: the controller the app shell mounts. It shows the workflow's
 *    choices with setChoices, feeds confirmed choices back as `choose` events, and pauses with
 *    clearChoices whenever Instagram is not the verified foreground app.
 *
 * UNVERIFIED: never run on a device or against real Instagram.
 */
import { createInstagramWorkflow } from './workflow.js';
import { INSTAGRAM_PACKAGE_NAME } from './snapshot.js';
import { MAX_CHOICES, MAX_CHOICE_LABEL } from '../capabilities.js';

export const INSTAGRAM_PACKAGE = INSTAGRAM_PACKAGE_NAME;
/** Prefix that keeps workflow choice ids clear of the app's reserved ids (for example "back"). */
export const NATIVE_CHOICE_PREFIX = 'ig:';

/** Refusal reasons meaning Instagram is no longer the verified, approved foreground app. */
export const APP_GONE_REASONS = Object.freeze(['foreground_mismatch', 'not_approved', 'accessibility_disconnected', 'package_not_allowed']);
const GONE = new Set(APP_GONE_REASONS);

const REASON_TEXT = {
  foreground_mismatch: 'Instagram is no longer the foreground app.',
  not_approved: 'Instagram is not approved in the Wink Wink, Nudge Nudge overlay.',
  accessibility_disconnected: 'Wink Wink, Nudge Nudge\'s Accessibility service is off.',
  package_not_allowed: 'The foreground app is not supported.',
  no_window: 'Android has no readable window right now.',
  no_snapshot: 'There is no current screen reading; Wink Wink, Nudge Nudge must look again.',
  snapshot_stale: 'The screen reading is out of date; Wink Wink, Nudge Nudge must look again.',
  node_not_found: 'That control is no longer on screen.',
  node_changed: 'That control changed after it was read; nothing was done.',
  action_not_supported: 'Instagram does not allow that action on this control.',
  dispatch_failed: 'Android could not carry out the action.',
  invalid_request: 'Wink Wink, Nudge Nudge sent a request Android rejected.',
};

function reasonText(status, reason) {
  const text = REASON_TEXT[reason];
  if (text) return text;
  return `Android did not complete the action (${status}${reason && reason !== 'none' ? `: ${reason}` : ''}).`;
}

function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

function boundsKey(b) {
  return b ? `${b.left},${b.top},${b.right},${b.bottom}` : '';
}

/**
 * Native node ids ("s7n12") change with every snapshot, but the workflow compares ids across
 * snapshots (choice tokens, like verification). Derive an id from what identifies a view
 * independent of its state: role, view id, bounds and text. The `description` is left out when a
 * view id exists, because Like/Liked lives there. Identical keys get a numbered suffix.
 */
function stableKey(node) {
  return [node.role ?? '', node.viewId ?? '', boundsKey(node.bounds), node.text ?? '', node.viewId ? '' : (node.description ?? '')].join('|');
}

/**
 * @param {object} capabilities Result of createCapabilities(plugin).
 * @param {{ onGone?: (reason: string) => void, edgeGuard?: boolean }} [options]
 *   edgeGuard (default true): native bounds are clipped to the screen, so a view cut off by the
 *   top or bottom edge looks fully visible. Treat nodes touching those edges as not visible.
 */
export function createInstagramNativeAdapter(capabilities, { onGone = () => {}, edgeGuard = true } = {}) {
  if (!capabilities || typeof capabilities.getForegroundSnapshot !== 'function') throw new TypeError('capabilities are required');
  let nativeIds = new Map(); // stable id -> native id, valid for the latest Instagram snapshot only
  let gone = null;           // set once Instagram stops being verified; cleared by rearm()
  let issue = null;          // last refusal, { status, reason }
  let verified = false;      // the latest snapshot was Instagram and nothing was attempted since
  let truncated = false;     // the latest snapshot hit the native node limits

  const markGone = (reason) => { gone = reason; nativeIds = new Map(); verified = false; try { onGone(reason); } catch { /* listener errors never matter here */ } };
  const refused = (status, reason) => ({ status, reason: reasonText(status, reason), code: reason });
  const instagramOnly = () => capabilities.packageName === INSTAGRAM_PACKAGE;

  function noteResult(result) {
    if (result && GONE.has(result.reason)) markGone(result.reason);
  }

  async function run(call) {
    // Never act unless the latest successful snapshot came from Instagram.
    if (gone) return refused('blocked', gone);
    if (!verified || !instagramOnly()) return refused('blocked', 'foreground_mismatch');
    const target = call.needsNode ? nativeIds.get(call.id) : null;
    if (call.needsNode && !target) return refused('stale', 'node_not_found');
    verified = false; // every attempt discards the native snapshot: look again before the next one
    let result;
    try { result = await call.invoke(target); } catch {
      // An unexpected throw may or may not have reached Android: report it as unknown.
      nativeIds = new Map();
      return { status: 'error', reason: 'Android could not carry out the action; its outcome is unknown.', code: 'dispatch_failed' };
    }
    nativeIds = new Map(); // every attempt discards the native snapshot
    if (!result || typeof result.status !== 'string') return { status: 'error', reason: 'Android returned no result; the outcome is unconfirmed.', code: 'dispatch_failed' };
    issue = result.status === 'ok' ? null : { status: result.status, reason: result.reason };
    noteResult(result);
    if (result.status === 'ok') return { status: 'accepted', code: 'none' };
    return refused(result.status, result.reason);
  }

  return {
    /** Last native refusal ({ status, reason }) or null. */
    lastIssue: () => issue,
    /** True when the latest snapshot hit the native node, depth or visit limits (nodes may be missing). */
    truncated: () => truncated,
    /** The reason Instagram stopped being verified, or null. */
    goneReason: () => gone,
    /** Allow actions again after the shell asked to look at the screen again. */
    rearm() { gone = null; issue = null; },
    /** Forget every id and refuse to act until rearm(). */
    reset(reason = 'foreground_mismatch') { gone = reason; nativeIds = new Map(); verified = false; },

    async getForegroundSnapshot() {
      nativeIds = new Map(); verified = false; truncated = false;
      if (gone) return null;
      let snap;
      try { snap = await capabilities.getForegroundSnapshot(); } catch { issue = { status: 'error', reason: 'dispatch_failed' }; return null; }
      if (!snap || snap.status !== 'ok') {
        issue = { status: snap?.status ?? 'error', reason: snap?.reason ?? 'no_snapshot' };
        noteResult(snap);
        return null;
      }
      issue = null;
      const screen = snap.screen && snap.screen.width > 0 && snap.screen.height > 0 ? snap.screen : null;
      const viewport = screen ? { left: 0, top: 0, right: screen.width, bottom: screen.height } : undefined;
      const ids = new Map();
      const nodes = (Array.isArray(snap.nodes) ? snap.nodes : []).map((node) => {
        const base = hash(stableKey(node));
        let id = base;
        for (let i = 1; ids.has(id); i += 1) id = `${base}-${i}`;
        ids.set(id, node.id);
        const clipped = edgeGuard && viewport && node.bounds && (node.bounds.top <= viewport.top || node.bounds.bottom >= viewport.bottom);
        return {
          id,
          role: node.role,
          viewId: node.viewId || undefined,
          text: node.text,
          contentDescription: node.description,
          bounds: node.bounds,
          clickable: node.clickable === true,
          scrollable: node.scrollable === true,
          editable: node.editable === true,
          enabled: node.enabled !== false,
          visibleToUser: !clipped,
          // Native snapshots carry no checked/selected state and no parent ids.
        };
      });
      // Only an Instagram snapshot may ever be acted on; anything else leaves the id map empty.
      if (snap.packageName === INSTAGRAM_PACKAGE) { nativeIds = ids; verified = true; }
      truncated = snap.truncated === true;
      return { packageName: snap.packageName, observationId: snap.snapshotId, viewport, truncated: snap.truncated === true, nodes };
    },

    performNodeAction: ({ id, action } = {}) => run({
      needsNode: true,
      id,
      invoke: (nativeId) => (action === 'click' ? capabilities.performNodeAction({ id: nativeId, action: 'click' }) : Promise.resolve({ status: 'unsupported', reason: 'action_not_supported' })),
    }),
    scroll: (direction) => run({ invoke: () => capabilities.scroll(direction) }),
    back: () => run({ invoke: () => capabilities.back() }),
  };
}

const toNativeId = (id) => `${NATIVE_CHOICE_PREFIX}${id}`;

function toLabel(label, fallback) {
  const text = String(label ?? '').replace(/[\p{Cc}\s]+/gu, ' ').trim();
  if (!text) return fallback;
  return text.length > MAX_CHOICE_LABEL ? `${text.slice(0, MAX_CHOICE_LABEL - 1)}…` : text;
}

/**
 * @param {object} capabilities Result of createCapabilities(plugin).
 * @param {{ selectors?: object, headMotion?: boolean, edgeGuard?: boolean }} [options]
 */
export function createInstagramNativeWorkflow(capabilities, { selectors, headMotion = false, edgeGuard = true } = {}) {
  for (const name of ['getForegroundSnapshot', 'performNodeAction', 'scroll', 'back', 'setChoices', 'clearChoices', 'onChoice', 'onReset']) {
    if (typeof capabilities?.[name] !== 'function') throw new TypeError(`capabilities.${name} is required`);
  }
  const adapter = createInstagramNativeAdapter(capabilities, { edgeGuard });
  const workflow = createInstagramWorkflow({ adapter, selectors, headMotion });

  let state = 'idle'; // idle | active | paused | stopped
  let reason = null;
  let view = null;
  let lastResult = null;
  let shown = new Map(); // native choice id -> workflow choice (with its token)
  let epoch = 0;         // bumped by every reset, pause and stop so late results are discarded
  let busy = false;
  let subscriptions = [];
  const listeners = new Set();

  const status = () => ({
    state, reason, view, lastResult,
    choices: [...shown.keys()],
    sendArmed: state === 'active' && shown.has(toNativeId('send')),
    truncated: adapter.truncated(),
  });
  const emit = (type, extra = {}) => {
    const update = { type, ...extra, status: status() };
    for (const listener of [...listeners]) { try { listener(update); } catch { /* a bad listener must not break the controller */ } }
    return update;
  };

  async function clearNative() {
    try { await capabilities.clearChoices(); } catch { /* nothing more can be done */ }
  }

  /** Stop offering anything: choices cleared, nothing can be acted on until start()/refresh(). */
  async function pause(why, type = 'paused', extra = {}) {
    epoch += 1;
    state = 'paused'; reason = why; view = null; shown = new Map();
    await clearNative();
    return emit(type, extra);
  }

  async function goneNow() {
    const code = adapter.goneReason();
    adapter.reset(code);
    return pause(`Instagram controls are paused: ${REASON_TEXT[code] ?? code}`, 'paused', { code });
  }

  /** Re-read the screen and show the workflow's choices (at most four) for it. */
  async function publish(myEpoch) {
    const next = await workflow.getView();
    if (myEpoch !== epoch) return status();
    if (adapter.goneReason()) { await goneNow(); return status(); }
    if (!next.active) {
      const issue = adapter.lastIssue();
      await pause(next.reason, 'paused', issue ? { code: issue.reason } : {});
      return status();
    }
    const choices = next.choices.slice(0, MAX_CHOICES);
    const wanted = choices.map((c) => ({ id: toNativeId(c.id), label: toLabel(c.label, c.id) }));
    let result;
    try { result = wanted.length ? await capabilities.setChoices(wanted) : await capabilities.clearChoices(); } catch {
      result = { status: 'error', reason: 'invalid_request' };
    }
    if (myEpoch !== epoch) { await clearNative(); return status(); }
    if (!result || result.status !== 'ok') {
      if (GONE.has(result?.reason)) { adapter.reset(result.reason); await goneNow(); return status(); }
      await pause(`Instagram controls are paused because Android would not show the choices (${result?.reason ?? 'no result'}).`, 'paused', { code: result?.reason });
      return status();
    }
    state = 'active'; reason = null; view = next;
    shown = new Map(choices.map((c) => [toNativeId(c.id), c]));
    emit('view');
    return status();
  }

  async function exclusive(fn) {
    if (busy) return { status: 'blocked', reason: 'Another Instagram action is still in progress.' };
    busy = true;
    try { return await fn(); } catch {
      return { status: 'error', reason: 'Instagram controls hit an unexpected error and were paused.' };
    } finally { busy = false; }
  }

  /** Send one event to the workflow, then refresh the choices. Never retries. */
  async function dispatch(event, { refresh = true } = {}) {
    const myEpoch = epoch;
    const result = await workflow.handleEvent(event);
    if (myEpoch !== epoch) return result; // reset or stop arrived meanwhile; it already cleaned up
    lastResult = result;
    // An ambiguous Send outcome must not leave Send staged for another tap.
    if (event.id === 'send' && result.status === 'error') await workflow.handleEvent({ type: 'choose', id: 'cancel' });
    if (adapter.goneReason()) { await goneNow(); emit('result', { result }); return result; }
    emit('result', { result });
    if (refresh) await publish(myEpoch);
    return result;
  }

  function subscribeNative() {
    if (subscriptions.length) return;
    subscriptions = [
      capabilities.onChoice((event) => { void onChoice(event); }),
      capabilities.onReset((event) => { void onReset(event); }),
    ];
  }

  async function onReset(event) {
    if (state === 'stopped' || state === 'idle') return;
    adapter.reset('foreground_mismatch');
    await workflow.handleEvent({ type: 'app-changed' });
    await pause('Instagram controls are paused until you approve Instagram again.', 'reset', { event: event?.event });
  }

  async function onChoice(event) {
    if (state !== 'active' || busy) return;
    const choice = shown.get(event?.id);
    if (!choice) return;
    if (event.targetPackage !== undefined && event.targetPackage !== INSTAGRAM_PACKAGE) {
      adapter.reset('foreground_mismatch');
      await pause('Instagram controls are paused: Instagram is no longer the foreground app.', 'paused', { code: 'foreground_mismatch' });
      return;
    }
    await exclusive(() => {
      shown = new Map(); // consume: a repeated event for the same tile cannot act twice
      // Built field by field: a choice event can never carry `deliberate`.
      return dispatch({ type: 'choose', id: choice.id, token: choice.token });
    });
  }

  async function begin() {
    adapter.rearm();
    epoch += 1;
    return publish(epoch);
  }

  return {
    /** Read the screen and show choices. Safe to call again; it is also how to resume after a reset. */
    async start() {
      if (state === 'stopped') { state = 'idle'; }
      subscribeNative();
      const out = await exclusive(begin);
      return out?.state ? out : { ...status(), ...out };
    },

    /** Look again (after the user approved the app, or the screen changed). */
    async refresh() {
      if (state === 'idle' || state === 'stopped') return { ...status(), status: 'blocked', reason: 'Instagram controls are not started.' };
      const out = await exclusive(begin);
      return out?.state ? out : { ...status(), ...out };
    },

    /** Remove listeners, clear the choices and stop acting. */
    async stop() {
      epoch += 1;
      const was = state;
      state = 'stopped'; reason = null; view = null; shown = new Map();
      const handles = subscriptions; subscriptions = [];
      await Promise.all(handles.map(async (h) => { try { await h.remove(); } catch { /* already gone */ } }));
      if (was !== 'idle') { await clearNative(); await workflow.handleEvent({ type: 'app-changed' }); }
      adapter.reset('foreground_mismatch');
      return emit('stopped').status;
    },

    /**
     * Send the staged share. Works only while the confirmation view's Send choice is on screen, and
     * only when the shell calls it for a deliberate gesture (for example a long blink on Send).
     * A plain choice confirmation never sends.
     */
    confirmDeliberate() {
      return exclusive(async () => {
        const send = shown.get(toNativeId('send'));
        if (state !== 'active' || !send) return { status: 'blocked', reason: 'There is no Send confirmation on screen.' };
        shown = new Map();
        return dispatch({ type: 'choose', id: 'send', token: send.token, deliberate: true });
      });
    },

    /** Gaze scrolling ('up' | 'down'); separate from the choices. */
    scroll(direction) {
      return exclusive(() => (state === 'active' ? dispatch({ type: 'gaze-scroll', direction }) : { status: 'blocked', reason: 'Instagram controls are not active.' }));
    },

    /** Toolbar Back. */
    back() {
      return exclusive(() => (state === 'active' ? dispatch({ type: 'back' }) : { status: 'blocked', reason: 'Instagram controls are not active.' }));
    },

    headTilt() {
      return exclusive(() => (state === 'active' ? dispatch({ type: 'head-tilt' }) : { status: 'blocked', reason: 'Instagram controls are not active.' }));
    },
    toggleHeadMotion() { return workflow.handleEvent({ type: 'toggle-head-motion' }); },
    headCalibrated() { return workflow.handleEvent({ type: 'head-calibrated' }); },

    getStatus: status,
    /** Listen for { type: 'view' | 'result' | 'paused' | 'reset' | 'stopped', status }. Returns an unsubscribe function. */
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
