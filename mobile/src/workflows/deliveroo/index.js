/**
 * Deliveroo app-specific actions for Glance on Android.
 *
 * Self-contained: the only device access is an injected `adapter` implementing
 * the shared native-actions contract (see createDeliverooWorkflow). Rules:
 *  - Active only while the foreground snapshot is com.deliveroo.orderapp.
 *  - At most DELIVEROO_MAX_CHOICES (4) on-screen choices, including Back and
 *    Basket. Scrolling is a separate gaze-edge event, not a choice.
 *  - Head tilt is optional; every head action has a gaze/blink equivalent
 *    (`back`), and a toggle switches head motion on and off.
 *  - Placing an order, payment and address changes are never offered or
 *    clicked; checkout is a human-confirmation stop. Destructive edits need
 *    a second, explicit `confirm` event.
 * UNVERIFIED: never run against the real Deliveroo app or native layer.
 */
import {
  analyzeSnapshot, DEFAULT_PATTERNS, DELIVEROO_MAX_CHOICES, DELIVEROO_PACKAGE_NAME,
  humanOnlyReason, Screen,
} from './screens.js';

export { DELIVEROO_MAX_CHOICES, DELIVEROO_PACKAGE_NAME, Screen, analyzeSnapshot };

export const ACTION_COOLDOWN_MS = 800;
export const CONFIRMATION_TTL_MS = 8000;

export function isDeliverooPackage(packageName) {
  return packageName === DELIVEROO_PACKAGE_NAME;
}

const HUMAN_CHECKOUT_MESSAGE =
  'Review the order, then place it yourself on the phone. Wink Wink, Nudge Nudge never places orders or authorises payment.';

/** Truncate once, at the single place choice lists are produced. */
export function capChoices(choices) {
  return choices.slice(0, DELIVEROO_MAX_CHOICES);
}

/**
 * Build the visible choices for an analysed screen. Slots are reserved for
 * Back and Basket first, then filled by the focused item's actions.
 */
export function buildChoices(info, focusIndex = 0, headMotion = false) {
  const choices = [];
  const focus = info.items.length ? info.items[Math.min(focusIndex, info.items.length - 1)] : null;
  const push = (id, label, extra = {}) => choices.push({ id, label, needsConfirmation: false, ...extra });

  switch (info.screen) {
    case Screen.RESTAURANTS:
      if (focus) push('open-restaurant', `Open ${focus.label}`, { nodeId: focus.nodeId, expect: focus.label });
      break;
    case Screen.MENU:
      if (focus) {
        push('open-item', `Open ${focus.label}`, { nodeId: focus.nodeId, expect: focus.label });
        if (focus.quickAdd) push('quick-add', `Add ${focus.label}`, { nodeId: focus.quickAdd, expect: null });
      }
      break;
    case Screen.ITEM: {
      const option = info.options.length ? info.options[Math.min(focusIndex, info.options.length - 1)] : null;
      if (option) push('select-option', `Choose ${option.label}`, { nodeId: option.nodeId, expect: option.label });
      if (info.addToBasket) push('add-to-basket', info.addToBasket.label, { nodeId: info.addToBasket.nodeId, expect: info.addToBasket.label });
      break;
    }
    case Screen.BASKET:
      if (info.checkout) push('review-checkout', 'Review checkout', { nodeId: info.checkout.nodeId, expect: info.checkout.label });
      if (focus && focus.remove) {
        push('remove-item', `Remove ${focus.label}`, { nodeId: focus.remove, expect: null, needsConfirmation: true });
      }
      break;
    default:
      break; // CHECKOUT, CONFLICT, UNKNOWN: nothing but Back and Basket.
  }
  if (info.basket) push('open-basket', 'Basket', { nodeId: info.basket.nodeId, expect: info.basket.label });
  // Back is last so it is dropped only if the cap is ever hit; reserve it explicitly.
  const back = { id: 'back', label: 'Back', needsConfirmation: false, nodeId: info.back?.nodeId ?? null, expect: info.back?.label ?? null };
  return capChoices([...choices.slice(0, DELIVEROO_MAX_CHOICES - 1), back]);
}

function normalizeResult(raw) {
  const status = typeof raw === 'string' ? raw : raw?.status;
  if (raw?.ok === true || status === 'sent' || status === 'accepted') return { ok: true };
  const known = ['blocked', 'stale', 'unsupported', 'error'];
  return { ok: false, status: known.includes(status) ? status : 'error', reason: raw?.reason || raw?.message || 'The native action was not accepted.' };
}

/**
 * Adapter contract (all methods may be async):
 *   getForegroundSnapshot() -> { packageName, snapshotId, nodes: [...] } | null
 *   performNodeAction({ id, action: 'click', packageName, snapshotId })
 *       -> { status: 'sent'|'accepted'|'blocked'|'stale'|'unsupported'|'error', reason? }
 *   scroll(direction: 'up'|'down') -> same result shape
 *   back()   [optional] -> same result shape; otherwise a visible back node is clicked
 */
export function createDeliverooWorkflow({ adapter, now = () => Date.now(), patterns = DEFAULT_PATTERNS } = {}) {
  const state = {
    mode: 'browsing', // 'browsing' | 'choices'
    headMotion: false,
    headCalibrated: false,
    focus: 0,
    screen: null,
    lastAction: -Infinity,
    busy: false,
    presented: null, // choices last shown, for stale checks
    pending: null, // awaiting explicit confirmation
  };

  async function snapshot() {
    if (!adapter || typeof adapter.getForegroundSnapshot !== 'function') return { error: 'The native action service is unavailable.' };
    try {
      const snap = await adapter.getForegroundSnapshot();
      if (!snap || typeof snap !== 'object') return { error: 'No foreground snapshot is available.' };
      return { snap };
    } catch (e) {
      return { error: e?.message || 'The foreground snapshot failed.' };
    }
  }

  function viewFrom(snap, info) {
    const active = isDeliverooPackage(snap?.packageName);
    if (!active) {
      return { active: false, screen: null, choices: [], scroll: { up: false, down: false }, mode: state.mode,
        headMotion: state.headMotion, hint: 'Wink Wink, Nudge Nudge only works in the Deliveroo app.' };
    }
    if (state.screen !== info.screen) { state.screen = info.screen; state.focus = 0; state.pending = null; }
    const count = info.screen === Screen.ITEM ? info.options.length : info.items.length;
    state.focus = count ? Math.min(state.focus, count - 1) : 0;
    const choices = buildChoices(info, state.focus, state.headMotion);
    state.presented = { screen: info.screen, snapshotId: info.snapshotId, choices };
    return {
      active: true,
      screen: info.screen,
      choices,
      scroll: { up: state.mode === 'browsing', down: state.mode === 'browsing' },
      mode: state.mode,
      headMotion: state.headMotion,
      focusIndex: state.focus,
      humanConfirmation: info.humanOnly ? { required: true, message: HUMAN_CHECKOUT_MESSAGE, summary: info.summary } : null,
      pendingConfirmation: state.pending ? { id: state.pending.id, prompt: state.pending.prompt } : null,
      hint: state.headMotion ? 'Head motion on: tilt = Back. Back also works by gaze and blink.' : 'Head motion off: use gaze and blink; Back is always available.',
    };
  }

  /** Fresh view of the current app; the shell should render this. */
  async function getView() {
    const { snap, error } = await snapshot();
    if (error) return { active: false, screen: null, choices: [], scroll: { up: false, down: false }, mode: state.mode, headMotion: state.headMotion, hint: error };
    return viewFrom(snap, isDeliverooPackage(snap.packageName) ? analyzeSnapshot(snap, patterns) : null);
  }

  const result = (status, reason, extra = {}) => ({ status, reason, ...extra });

  async function click(snap, info, choice) {
    const nodeId = choice.nodeId;
    const node = (snap.nodes || []).find((n) => String(n.id) === String(nodeId));
    if (!node) return result('stale', 'That control is no longer on screen.');
    const blockReason = humanOnlyReason(node, patterns);
    if (blockReason) return result('human-required', blockReason);
    let raw;
    try {
      raw = await adapter.performNodeAction({ id: nodeId, action: 'click', packageName: DELIVEROO_PACKAGE_NAME, snapshotId: info.snapshotId });
    } catch (e) {
      return result('error', e?.message || 'The native action failed; its outcome is unknown.');
    }
    const n = normalizeResult(raw);
    return n.ok ? result('sent', null) : result(n.status, n.reason);
  }

  async function goBack(snap, info) {
    if (typeof adapter.back === 'function') {
      let raw;
      try { raw = await adapter.back(); } catch (e) { return result('error', e?.message || 'Back failed; its outcome is unknown.'); }
      const n = normalizeResult(raw);
      return n.ok ? result('sent', null) : result(n.status, n.reason);
    }
    if (info.back) return click(snap, info, info.back);
    return result('unsupported', 'Back is not available on this screen.');
  }

  /** Revalidate a presented choice against the live screen. */
  function validate(info, choiceId) {
    const shown = state.presented;
    if (!shown || shown.screen !== info.screen) return { error: result('stale', 'The screen changed; look again before choosing.') };
    const wanted = shown.choices.find((c) => c.id === choiceId);
    if (!wanted) return { error: result('blocked', 'That choice is not on screen.') };
    const live = buildChoices(info, state.focus, state.headMotion).find((c) => c.id === choiceId);
    if (!live || live.nodeId !== wanted.nodeId || live.expect !== wanted.expect) {
      return { error: result('stale', 'The screen changed; look again before choosing.') };
    }
    return { choice: live };
  }

  async function act(choice, snap, info) {
    if (choice.id === 'back') return goBack(snap, info);
    const out = await click(snap, info, choice);
    if (out.status !== 'sent') return out;
    // Re-read the screen; never claim success the UI does not show.
    const after = await snapshot();
    const next = after.snap && isDeliverooPackage(after.snap.packageName) ? analyzeSnapshot(after.snap, patterns) : null;
    const changed = !!next && (next.screen !== info.screen);
    let verified = changed;
    if (choice.id === 'add-to-basket' || choice.id === 'quick-add') verified = changed || (!!next && next.basket?.label !== info.basket?.label);
    if (choice.id === 'select-option') verified = !!next && next.options.some((o) => o.nodeId === choice.nodeId && o.checked !== (info.options.find((p) => p.nodeId === choice.nodeId)?.checked));
    return result('sent', null, { verified, note: verified ? null : 'Sent, but the screen does not confirm the change. Check it before retrying.' });
  }

  async function handle(event) {
    if (!event || typeof event !== 'object') return result('blocked', 'Invalid control event.');
    const type = event.type;

    // Local state events: no device access, always allowed.
    if (type === 'toggle-head-motion' || type === 'set-head-motion') {
      state.headMotion = type === 'toggle-head-motion' ? !state.headMotion : !!event.enabled;
      state.headCalibrated = false;
      state.pending = null;
      return result('ok', null, { headMotion: state.headMotion });
    }
    if (type === 'head-calibrated') { state.headCalibrated = state.headMotion; return result('ok', null); }
    if (type === 'open-choices') { state.mode = 'choices'; return result('ok', null, { mode: state.mode }); }
    if (type === 'close-choices') { state.mode = 'browsing'; state.pending = null; return result('ok', null, { mode: state.mode }); }
    if (type === 'focus') {
      if (event.direction !== 'next' && event.direction !== 'prev') return result('blocked', 'Unknown focus direction.');
      const { snap, error } = await snapshot();
      if (error) return result('blocked', error);
      if (!isDeliverooPackage(snap.packageName)) return result('inactive', 'Wink Wink, Nudge Nudge only works in the Deliveroo app.');
      const info = analyzeSnapshot(snap, patterns);
      const count = info.screen === Screen.ITEM ? info.options.length : info.items.length;
      state.screen = info.screen === state.screen ? state.screen : info.screen;
      state.focus = count ? Math.max(0, Math.min(count - 1, state.focus + (event.direction === 'next' ? 1 : -1))) : 0;
      state.pending = null;
      return result('ok', null, { view: viewFrom(snap, info) });
    }
    if (type === 'app-changed') {
      state.pending = null; state.presented = null; state.screen = null;
      return result('blocked', 'App changed; Wink Wink, Nudge Nudge re-checks the foreground app before acting.');
    }

    // Everything below acts on the device.
    if (state.busy) return result('busy', 'An action is still running.');
    state.busy = true;
    try {
      const { snap, error } = await snapshot();
      if (error) return result('blocked', error);
      if (!isDeliverooPackage(snap.packageName)) { state.pending = null; return result('inactive', 'Wink Wink, Nudge Nudge only works in the Deliveroo app.'); }
      const info = analyzeSnapshot(snap, patterns);
      if (state.screen !== info.screen) { state.screen = info.screen; state.focus = 0; state.pending = null; }

      if (type === 'gaze-scroll') {
        if (state.mode !== 'browsing') return result('blocked', 'Scrolling is disabled while choices are open.');
        if (event.direction !== 'up' && event.direction !== 'down') return result('blocked', 'Unknown scroll direction.');
        if (now() - state.lastAction < ACTION_COOLDOWN_MS) return result('blocked', 'Please wait a moment.');
        let raw;
        try { raw = await adapter.scroll(event.direction); } catch (e) { return result('error', e?.message || 'Scroll failed.'); }
        const n = normalizeResult(raw);
        state.lastAction = now();
        state.focus = 0; state.pending = null;
        return n.ok ? result('sent', null) : result(n.status, n.reason);
      }

      let choiceId = null;
      if (type === 'back') choiceId = 'back';
      else if (type === 'head-tilt') {
        if (!state.headMotion) return result('blocked', 'Head motion is off; use Back.');
        if (!state.headCalibrated) return result('blocked', 'Head motion is calibrating; hold still, or use Back.');
        choiceId = 'back';
      } else if (type === 'choose' || type === 'confirm') {
        choiceId = typeof event.id === 'string' ? event.id : null;
      } else {
        return result('unsupported', 'This Deliveroo action is not supported.');
      }
      if (!choiceId) return result('blocked', 'No choice was given.');

      // Human-only controls are refused outright, even if named directly.
      if (/^(place-order|pay|payment|change-address)/.test(choiceId)) {
        return result('human-required', 'Placing an order, payment and address changes must be done by you on the phone.');
      }
      if (info.humanOnly && choiceId !== 'back') {
        return result('human-required', HUMAN_CHECKOUT_MESSAGE);
      }

      if (type !== 'confirm' && state.pending) state.pending = null;
      // Back is context-free: it acts on the live screen, never on a stale presentation.
      const { choice, error: stale } = choiceId === 'back'
        ? { choice: buildChoices(info, state.focus, state.headMotion).at(-1) }
        : validate(info, choiceId);
      if (stale) return stale;

      if (type === 'confirm') {
        const p = state.pending;
        if (!p || p.id !== choiceId || p.nodeId !== choice.nodeId || p.screen !== info.screen || now() - p.at > CONFIRMATION_TTL_MS) {
          state.pending = null;
          return result('blocked', 'Nothing is waiting for that confirmation.');
        }
        state.pending = null;
      } else if (choice.needsConfirmation) {
        state.pending = { id: choice.id, nodeId: choice.nodeId, screen: info.screen, at: now(), prompt: `${choice.label}? Confirm to continue.` };
        return result('needs-confirmation', state.pending.prompt, { id: choice.id });
      }

      if (now() - state.lastAction < ACTION_COOLDOWN_MS) return result('blocked', 'Please wait a moment.');
      state.lastAction = now();
      const out = await act(choice, snap, info);
      state.focus = 0;
      return out;
    } finally {
      state.busy = false;
    }
  }

  return { getView, handleEvent: handle, get state() { return { ...state }; } };
}

/** Minimal registration descriptor for a shared workflow registry. */
export const deliverooWorkflow = Object.freeze({
  id: 'deliveroo',
  packageName: DELIVEROO_PACKAGE_NAME,
  maxChoices: DELIVEROO_MAX_CHOICES,
  create: createDeliverooWorkflow,
});
