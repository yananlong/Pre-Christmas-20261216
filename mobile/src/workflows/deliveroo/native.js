/**
 * Binds the Deliveroo workflow (index.js) to the real native capabilities API
 * (../capabilities.js, `createCapabilities(registerPlugin('EyeNavOverlay'))`).
 *
 *   const controller = createDeliverooNativeWorkflow(createCapabilities(registerPlugin('EyeNavOverlay')));
 *   controller.subscribe((event) => render(event));   // { type: 'view' | 'result' | 'stopped' | 'error', ... }
 *   await controller.start();
 *
 * Two layers:
 *  - createDeliverooNativeAdapter(): translates native shapes (status ok|blocked|stale|
 *    unsupported|error, node `description`, node roles as class names) into what the workflow
 *    expects, and independently refuses anything that is not a plain click on a Deliveroo
 *    control that is safe to click.
 *  - createDeliverooNativeWorkflow(): the controller. It shows the workflow's choices as overlay
 *    tiles (setChoices), turns confirmed tiles (onChoice) into workflow events, and stops and
 *    clears the tiles when the foreground is not Deliveroo or the native side resets.
 *
 * UNVERIFIED: never run on a device or against the real Deliveroo app.
 */
import { MAX_CHOICES, validateChoices } from '../capabilities.js';
import { createDeliverooWorkflow } from './index.js';
import { analyzeSnapshot, DEFAULT_PATTERNS, humanOnlyReason } from './screens.js';

export const DELIVEROO_PACKAGE = 'com.deliveroo.orderapp';
/** Overlay choice ids are the workflow ids behind this prefix (the bare id "back" is reserved by the app). */
export const DELIVEROO_CHOICE_PREFIX = 'dv-';
export const CONFIRM_CHOICE_ID = `${DELIVEROO_CHOICE_PREFIX}confirm`;
export const CANCEL_CHOICE_ID = `${DELIVEROO_CHOICE_PREFIX}cancel`;
/** Native node ids expire after 30 s; used when a snapshot does not say. */
export const DEFAULT_SNAPSHOT_MAX_AGE_MS = 30_000;

/**
 * Workflow choice ids that may ever become overlay tiles. Anything else (for example a
 * place-order, payment or address choice, which the workflow never builds) is dropped here too.
 */
export const OFFERABLE_CHOICE_IDS = Object.freeze([
  'open-restaurant', 'open-item', 'quick-add', 'select-option', 'add-to-basket',
  'review-checkout', 'remove-item', 'open-basket', 'back',
]);

/** Native refusals meaning the approved Deliveroo session is gone; the controller stops on these. */
export const STOP_REASONS = Object.freeze(['foreground_mismatch', 'not_approved', 'accessibility_disconnected', 'package_not_allowed']);
const STALE_REASONS = new Set(['snapshot_stale', 'no_snapshot', 'node_not_found', 'node_changed']);
const NATIVE_STATUSES = new Set(['blocked', 'stale', 'unsupported', 'error']);

const REASON_TEXT = Object.freeze({
  invalid_request: 'The request was not valid.',
  accessibility_disconnected: 'Wink Wink, Nudge Nudge\'s Accessibility service is off.',
  not_approved: 'Deliveroo has not been approved in the Wink Wink, Nudge Nudge overlay.',
  foreground_mismatch: 'Deliveroo is no longer the foreground app.',
  package_not_allowed: 'Wink Wink, Nudge Nudge cannot act in this app.',
  no_window: 'No app window is available right now.',
  no_snapshot: 'The screen changed; look again.',
  snapshot_stale: 'The screen changed; look again.',
  node_not_found: 'That control is no longer on screen.',
  node_changed: 'That control changed; look again.',
  action_not_supported: 'That control does not support this action.',
  dispatch_failed: 'The action could not be delivered; its outcome is unknown.',
  human_required: 'Placing an order, payment and address changes must be done by you on the phone.',
  not_deliveroo: 'Wink Wink, Nudge Nudge only works in the Deliveroo app.',
});
const reasonText = (code) => REASON_TEXT[code] ?? 'The native action was not accepted.';

function refusal(status, code) {
  return { status, code, reason: reasonText(code) };
}

/** Map a native { status, reason } to the shape the workflow's normalizeResult understands. */
export function toWorkflowResult(raw) {
  if (!raw || typeof raw !== 'object') return refusal('error', 'dispatch_failed');
  if (raw.status === 'ok') return { status: 'sent', code: 'none' };
  const code = typeof raw.reason === 'string' ? raw.reason : 'none';
  let status = NATIVE_STATUSES.has(raw.status) ? raw.status : 'error';
  if (status !== 'unsupported' && STALE_REASONS.has(code)) status = 'stale';
  return { status, code, reason: reasonText(code) };
}

const ROLE_BY_CLASS = Object.freeze({
  radiobutton: 'radio', checkbox: 'checkbox', switch: 'checkbox', togglebutton: 'checkbox',
});

/**
 * Native SnapshotNode -> workflow node. Native has `description` where the workflow reads
 * `contentDescription`, class-name roles, no `checked` and no `parentId` (the workflow then
 * relies on bounds). `id` is the stable id from stableNodeId().
 */
export function adaptNode(node, id = node.id) {
  const role = ROLE_BY_CLASS[String(node.role ?? '').toLowerCase()] ?? node.role;
  return {
    id,
    text: node.text ?? '',
    contentDescription: node.description ?? '',
    viewId: node.viewId ?? '',
    role,
    className: node.role,
    clickable: node.clickable === true,
    scrollable: node.scrollable === true,
    enabled: node.enabled !== false,
    bounds: node.bounds,
  };
}

/**
 * Native node ids ("s7n12") change with every snapshot, but the workflow compares the node it
 * offered earlier with the live screen. So the workflow gets an id derived from what the node is
 * (role, view id, label and position); the adapter translates it back to the latest native id
 * when clicking. If the node moved or changed in between, the id no longer exists: stale.
 */
export function stableNodeId(node) {
  const b = node.bounds ?? {};
  return [node.role ?? '', node.viewId ?? '', node.text ?? '', node.description ?? '', b.left, b.top, b.right, b.bottom].join('|');
}

/** Adapt a native node list (editable fields dropped) and return the stable-id map back to native ids. */
export function adaptNodes(nativeNodes) {
  const nodes = [];
  const index = new Map(); // stable id -> { node, nativeId }
  for (const native of Array.isArray(nativeNodes) ? nativeNodes : []) {
    if (!native || native.id == null || native.editable === true) continue;
    let id = stableNodeId(native);
    for (let n = 2; index.has(id); n += 1) id = `${stableNodeId(native)}~${n}`;
    const node = adaptNode(native, id);
    nodes.push(node);
    index.set(id, { node, nativeId: native.id });
  }
  return { nodes, index };
}

/**
 * @param {import('../capabilities.js').createCapabilities} capabilities  a Capabilities object
 * @param {{ now?: () => number, patterns?: object, onNativeResult?: (r: {source: string, status: string, code: string}) => void }} [options]
 */
export function createDeliverooNativeAdapter(capabilities, { now = () => Date.now(), patterns = DEFAULT_PATTERNS, onNativeResult = () => {} } = {}) {
  if (!capabilities) throw new TypeError('capabilities are required.');
  let held = null; // latest Deliveroo snapshot: { snapshotId, receivedAt, maxAgeMs, nodes: Map(stable id -> { node, nativeId }), checkout: boolean }

  const report = (source, result) => {
    try { onNativeResult({ source, status: result.status, code: result.code }); } catch { /* observers must not break actions */ }
    return result;
  };
  const refuse = (source, status, code) => report(source, refusal(status, code));
  const inDeliveroo = () => capabilities.packageName === DELIVEROO_PACKAGE;

  return {
    /** Workflow-shaped snapshot. Throws (the workflow reports it) when native refuses. */
    async getForegroundSnapshot() {
      held = null;
      let snap;
      try {
        snap = await capabilities.getForegroundSnapshot();
      } catch (error) {
        report('snapshot', refusal('error', 'dispatch_failed'));
        throw new Error(error?.message || 'The foreground snapshot failed.');
      }
      if (!snap || typeof snap !== 'object' || snap.status !== 'ok') {
        const result = toWorkflowResult(snap && typeof snap === 'object' ? snap : null);
        report('snapshot', result);
        throw new Error(result.reason);
      }
      if (snap.packageName !== DELIVEROO_PACKAGE) {
        // Nothing from another app is passed on; the controller stops on this report.
        report('snapshot', refusal('blocked', 'foreground_mismatch'));
        return { packageName: snap.packageName, snapshotId: null, nodes: [] };
      }
      const { nodes, index } = adaptNodes(snap.nodes);
      const snapshotId = snap.snapshotId != null ? String(snap.snapshotId) : null;
      const out = { packageName: snap.packageName, snapshotId, nodes };
      held = {
        snapshotId,
        receivedAt: now(),
        maxAgeMs: Number.isFinite(snap.maxAgeMs) && snap.maxAgeMs > 0 ? snap.maxAgeMs : DEFAULT_SNAPSHOT_MAX_AGE_MS,
        nodes: index,
        checkout: analyzeSnapshot(out, patterns).humanOnly,
      };
      return out;
    },

    /** Click only; every other action, and any control the human-only rules cover, is refused here. */
    async performNodeAction(request) {
      const { id, action, snapshotId } = request ?? {};
      if (action !== 'click') return refuse('node', 'unsupported', 'action_not_supported');
      if (!inDeliveroo()) { held = null; return refuse('node', 'blocked', 'foreground_mismatch'); }
      const snap = held;
      if (!snap || now() - snap.receivedAt > snap.maxAgeMs) { held = null; return refuse('node', 'stale', 'snapshot_stale'); }
      if (snapshotId != null && snap.snapshotId != null && String(snapshotId) !== snap.snapshotId) { held = null; return refuse('node', 'stale', 'snapshot_stale'); }
      const entry = snap.nodes.get(String(id));
      const node = entry?.node;
      if (!node) { held = null; return refuse('node', 'stale', 'node_not_found'); }
      if (snap.checkout || humanOnlyReason(node, patterns)) return refuse('node', 'blocked', 'human_required');
      if (!node.clickable || !node.enabled) return refuse('node', 'unsupported', 'action_not_supported');
      held = null; // native discards the snapshot after any attempt; so do we
      let raw;
      try {
        raw = await capabilities.performNodeAction({ id: entry.nativeId, action: 'click' });
      } catch (error) {
        report('node', refusal('error', 'dispatch_failed'));
        throw new Error(error?.message || 'The native action failed; its outcome is unknown.');
      }
      return report('node', toWorkflowResult(raw));
    },

    async scroll(direction) {
      if (!inDeliveroo()) { held = null; return refuse('scroll', 'blocked', 'foreground_mismatch'); }
      held = null;
      let raw;
      try { raw = await capabilities.scroll(direction); } catch (error) {
        report('scroll', refusal('error', 'dispatch_failed'));
        throw new Error(error?.message || 'Scroll failed.');
      }
      return report('scroll', toWorkflowResult(raw));
    },

    async back() {
      if (!inDeliveroo()) { held = null; return refuse('back', 'blocked', 'foreground_mismatch'); }
      held = null;
      let raw;
      try { raw = await capabilities.back(); } catch (error) {
        report('back', refusal('error', 'dispatch_failed'));
        throw new Error(error?.message || 'Back failed; its outcome is unknown.');
      }
      return report('back', toWorkflowResult(raw));
    },
  };
}

const METHODS = ['getForegroundSnapshot', 'performNodeAction', 'scroll', 'back', 'setChoices', 'clearChoices', 'onChoice', 'onReset'];

/**
 * @param {object} capabilities  from createCapabilities(registerPlugin('EyeNavOverlay'))
 * @param {{ now?: () => number, patterns?: object, createWorkflow?: typeof createDeliverooWorkflow }} [options]
 */
export function createDeliverooNativeWorkflow(capabilities, { now = () => Date.now(), patterns = DEFAULT_PATTERNS, createWorkflow = createDeliverooWorkflow } = {}) {
  if (!capabilities || METHODS.some((name) => typeof capabilities[name] !== 'function')) {
    throw new TypeError('capabilities must come from createCapabilities().');
  }

  let running = false;
  let session = 0;
  let stopReason = null;
  let lastCode = null; // latest native/adapter refusal code, used as the stop reason
  let workflow = null;
  let subscriptions = [];
  let shown = new Map(); // overlay id -> { workflowId, label, kind: 'choice' | 'confirm' | 'cancel' }
  let lastView = null;
  let queue = Promise.resolve();
  const listeners = new Set();

  const emit = (event) => {
    for (const listener of [...listeners]) { try { listener(event); } catch { /* a bad listener must not break the controller */ } }
  };
  const alive = (token) => running && token === session;
  const enqueue = (task) => { const run = queue.then(task, task); queue = run.catch(() => {}); return run; };
  const stoppedResult = () => ({ status: 'stopped', reason: stopReason ?? 'not_started' });

  function removeSubscriptions() {
    const handles = subscriptions;
    subscriptions = [];
    for (const handle of handles) { try { Promise.resolve(handle?.remove?.()).catch(() => {}); } catch { /* best effort */ } }
  }

  /** Invalidate the session now (no further native calls from queued work), then clear tiles once in-flight work ends. */
  function stopNow(reason) {
    if (!running) return Promise.resolve();
    running = false;
    session += 1;
    stopReason = reason;
    shown = new Map();
    removeSubscriptions();
    emit({ type: 'stopped', reason });
    const cleared = queue.then(() => capabilities.clearChoices()).catch(() => {});
    queue = cleared;
    return cleared;
  }

  function onNativeResult(token, { code }) {
    if (token !== session) return;
    if (code && code !== 'none') lastCode = code;
    if (STOP_REASONS.includes(code)) stopNow(code);
  }

  async function clearShown(token, force = false) {
    if (!force && shown.size === 0) return;
    shown = new Map();
    if (!alive(token) && !force) return;
    try {
      const result = await capabilities.clearChoices();
      if (result && result.status !== 'ok' && STOP_REASONS.includes(result.reason) && alive(token)) stopNow(result.reason);
    } catch (error) {
      if (alive(token)) emit({ type: 'error', message: error?.message || 'Clearing the choices failed.' });
    }
  }

  /** Overlay tiles for workflow choices: allow-listed ids only, labels re-checked against the human-only rules. */
  function tilesFor(choices) {
    return choices
      .filter((choice) => OFFERABLE_CHOICE_IDS.includes(choice.id) && !humanOnlyReason({ text: choice.label }, patterns))
      .map((choice) => ({ id: `${DELIVEROO_CHOICE_PREFIX}${choice.id}`, label: choice.label, workflowId: choice.id, kind: 'choice' }));
  }

  async function showTiles(token, tiles) {
    if (!alive(token)) return false;
    if (tiles.length > MAX_CHOICES) {
      await clearShown(token, true);
      emit({ type: 'error', message: `Refusing to show more than ${MAX_CHOICES} choices.` });
      return false;
    }
    let result;
    try {
      validateChoices(tiles.map(({ id, label }) => ({ id, label })));
      result = await capabilities.setChoices(tiles.map(({ id, label }) => ({ id, label })));
    } catch (error) {
      if (!alive(token)) return false;
      shown = new Map();
      emit({ type: 'error', message: error?.message || 'The choices could not be shown.' });
      return false;
    }
    if (!alive(token)) return false;
    if (!result || result.status !== 'ok') {
      shown = new Map();
      const code = result?.reason;
      if (STOP_REASONS.includes(code)) stopNow(code);
      else emit({ type: 'error', message: reasonText(code) });
      return false;
    }
    shown = new Map(tiles.map((tile) => [tile.id, tile]));
    return true;
  }

  /** Read the live screen and reflect it on the overlay. Stops when the foreground is not Deliveroo. */
  async function publish(token) {
    const view = await workflow.getView();
    if (!alive(token)) return view;
    lastView = view;
    if (!view.active) {
      emit({ type: 'view', view });
      stopNow(lastCode ?? 'not_deliveroo'); // not awaited: it waits for this queued task
      return view;
    }
    if (workflow.state.mode === 'choices') await showTiles(token, tilesFor(view.choices));
    else await clearShown(token);
    if (alive(token)) emit({ type: 'view', view });
    return view;
  }

  async function showConfirmation(token) {
    const pending = workflow.state.pending;
    const asked = [...shown.values()].find((tile) => tile.kind === 'choice' && tile.workflowId === pending?.id);
    if (!pending || !asked) { await publish(token); return; }
    const tiles = [
      { id: CONFIRM_CHOICE_ID, label: `Confirm: ${asked.label}`, workflowId: pending.id, kind: 'confirm' },
      { id: CANCEL_CHOICE_ID, label: 'Cancel', workflowId: pending.id, kind: 'cancel' },
    ];
    if (await showTiles(token, tiles) && alive(token)) {
      lastView = { ...lastView, pendingConfirmation: { id: pending.id, prompt: pending.prompt } };
      emit({ type: 'view', view: lastView });
    }
  }

  /** React to a workflow result. Never retries an action. */
  async function settle(token, result) {
    if (!alive(token)) return result;
    emit({ type: 'result', result });
    switch (result.status) {
      case 'inactive':
        stopNow(lastCode ?? 'not_deliveroo');
        break;
      case 'needs-confirmation':
        await showConfirmation(token);
        break;
      case 'error': {
        // The outcome is unknown: drop the tiles and the choices mode; the user must reopen explicitly.
        await workflow.handleEvent({ type: 'close-choices' });
        await clearShown(token, true);
        break;
      }
      default:
        await publish(token);
    }
    return result;
  }

  async function dispatch(event, { publishAfter = true } = {}) {
    if (!running) return stoppedResult();
    const token = session;
    return enqueue(async () => {
      if (!alive(token)) return stoppedResult();
      const result = await workflow.handleEvent(event);
      if (!alive(token)) return result;
      if (publishAfter) return settle(token, result);
      // Scroll and head-motion bookkeeping: report, never re-show the tiles.
      emit({ type: 'result', result });
      if (result.status === 'inactive') stopNow(lastCode ?? 'not_deliveroo');
      return result;
    });
  }

  async function handleChoice(token, event) {
    if (!alive(token)) return;
    const tile = shown.get(event?.id);
    if (!tile) return; // not a tile currently shown by this controller
    if (event.targetPackage !== undefined && event.targetPackage !== DELIVEROO_PACKAGE) {
      stopNow('foreground_mismatch');
      return;
    }
    let result;
    if (tile.kind === 'cancel') {
      await workflow.handleEvent({ type: 'close-choices' });
      await workflow.handleEvent({ type: 'open-choices' });
      await publish(token);
      return;
    }
    if (tile.kind === 'confirm') result = await workflow.handleEvent({ type: 'confirm', id: tile.workflowId });
    else result = await workflow.handleEvent({ type: 'choose', id: tile.workflowId });
    await settle(token, result);
  }

  const controller = {
    /** Subscribe to { type: 'view', view } | { type: 'result', result } | { type: 'error', message } | { type: 'stopped', reason }. */
    subscribe(listener) {
      if (typeof listener !== 'function') throw new TypeError('listener must be a function.');
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    /** Begin a session with fresh workflow state. Resolves { status: 'running', view } or { status: 'stopped', reason }. */
    async start() {
      if (running) return { status: 'running', view: lastView };
      running = true;
      stopReason = null;
      lastCode = null;
      const token = ++session;
      shown = new Map();
      lastView = null;
      const adapter = createDeliverooNativeAdapter(capabilities, { now, patterns, onNativeResult: (r) => onNativeResult(token, r) });
      workflow = createWorkflow({ adapter, now, patterns });
      const handlers = [
        await capabilities.onChoice((event) => { enqueue(() => handleChoice(token, event)).catch(() => {}); }),
        await capabilities.onReset((event) => { if (alive(token)) stopNow(`reset:${event?.event ?? 'unknown'}`); }),
      ];
      if (!alive(token)) {
        for (const handle of handlers) { try { Promise.resolve(handle?.remove?.()).catch(() => {}); } catch { /* best effort */ } }
        return stoppedResult();
      }
      subscriptions = handlers;
      const view = await enqueue(() => (alive(token) ? publish(token) : null));
      return alive(token) ? { status: 'running', view } : stoppedResult();
    },

    /** Stop, drop every handler and clear the overlay tiles. Safe to call at any time. */
    async stop(reason = 'stopped') {
      await stopNow(reason);
      await queue;
      return { status: 'stopped', reason: stopReason ?? reason };
    },

    /** Re-read the screen and refresh the tiles (call after the screen has changed, e.g. after gaze scrolling). */
    async refresh() {
      if (!running) return stoppedResult();
      const token = session;
      return enqueue(async () => (alive(token) ? { status: 'ok', view: await publish(token) } : stoppedResult()));
    },

    /** Show the workflow's choices (at most four) as overlay tiles; this pauses gaze scrolling natively. */
    openChoices() { return dispatch({ type: 'open-choices' }); },
    /** Hide the tiles and return to browsing with gaze scrolling. */
    closeChoices() { return dispatch({ type: 'close-choices' }); },
    /** Gaze-edge scroll; separate from the choices and refused while they are open. */
    scroll(direction) { return dispatch({ type: 'gaze-scroll', direction }, { publishAfter: false }); },
    /** Move the focused item ('next' | 'prev') and refresh the tiles to match. */
    focus(direction) { return dispatch({ type: 'focus', direction }); },
    back() { return dispatch({ type: 'back' }); },
    headTilt() { return dispatch({ type: 'head-tilt' }); },
    setHeadMotion(enabled) { return dispatch({ type: 'set-head-motion', enabled: !!enabled }, { publishAfter: false }); },
    headCalibrated() { return dispatch({ type: 'head-calibrated' }, { publishAfter: false }); },

    get state() {
      return {
        running,
        stopReason,
        mode: workflow?.state.mode ?? 'browsing',
        view: lastView,
        tiles: [...shown.values()].map(({ id, label }) => ({ id, label })),
      };
    },
  };
  return controller;
}
