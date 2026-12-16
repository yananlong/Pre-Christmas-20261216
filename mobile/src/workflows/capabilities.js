// Shared, typed access for workflow modules (mobile/src/workflows/<app>/) to the single
// foreground app the user approved in the Android overlay. See README.md in this folder.
//
// Everything here is plain JavaScript with no React or Capacitor import, so it can be tested
// with `node --test`. The native plugin is injected: pass the object returned by
// registerPlugin('EyeNavOverlay').

export const MAX_CHOICES = 4;
export const MAX_CHOICE_LABEL = 60;
export const NODE_ACTIONS = Object.freeze(['click', 'scroll_forward', 'scroll_backward']);
export const SCROLL_DIRECTIONS = Object.freeze(['up', 'down']);
/** Native events after which every id, snapshot and choice from before is invalid. */
export const RESET_EVENTS = Object.freeze(['targetChanged', 'targetUnverified', 'targetDeclined', 'dismiss']);

// Ids owned by the app's own controls and prompts; mirrors EyeNavNodePolicy.java.
const RESERVED_IDS = new Set(['back', 'head', 'up', 'down', 'pause', 'stop', 'approve', 'decline', 'ask',
  'menu-back', 'practice', 'scroll_up', 'scroll_down']);
const CHOICE_ID = /^[A-Za-z0-9_.:-]{1,40}$/;
const NODE_ID = /^s[0-9]{1,12}n[0-9]{1,6}$/;

function clean(value, max) {
  return String(value ?? '').replace(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, max);
}

/**
 * Validate and normalise proposed choices. Rejects instead of trimming the list, so a workflow
 * never silently loses an option the user was meant to see. Throws on invalid input.
 * @param {Array<{id: string, label: string}>} choices
 * @returns {Array<{id: string, label: string}>}
 */
export function validateChoices(choices) {
  if (!Array.isArray(choices)) throw new TypeError('choices must be an array');
  if (choices.length > MAX_CHOICES) throw new RangeError(`At most ${MAX_CHOICES} choices can be shown at a time.`);
  const seen = new Set();
  return choices.map((choice) => {
    const id = choice?.id;
    if (typeof id !== 'string' || !CHOICE_ID.test(id)) throw new TypeError('A choice id is missing or has unsupported characters.');
    const lower = id.toLowerCase();
    if (RESERVED_IDS.has(lower) || lower.startsWith('answer:') || lower.startsWith('task:')) throw new TypeError(`The choice id "${id}" is reserved by Wink Wink, Nudge Nudge.`);
    if (seen.has(lower)) throw new TypeError('Choice ids must be unique.');
    seen.add(lower);
    const label = clean(choice?.label, MAX_CHOICE_LABEL);
    if (!label) throw new TypeError('Every choice needs a label.');
    return { id, label };
  });
}

/** Throws unless `id` is a node id from a snapshot and `action` is a supported node action. */
export function validateNodeAction({ id, action } = {}) {
  if (typeof id !== 'string' || !NODE_ID.test(id)) throw new TypeError('id must be a node id from getForegroundSnapshot().');
  if (!NODE_ACTIONS.includes(action)) throw new TypeError(`action must be one of ${NODE_ACTIONS.join(', ')}.`);
  return { id, action };
}

export function validateDirection(direction) {
  if (!SCROLL_DIRECTIONS.includes(direction)) throw new TypeError('direction must be "up" or "down".');
  return direction;
}

/**
 * Filter snapshot nodes. All given criteria must match; text matching is case-insensitive and
 * checks both text and description.
 * @param {{nodes?: Array<object>}} snapshot
 * @param {{viewId?: string, viewIdIncludes?: string, textIncludes?: string, clickable?: boolean, scrollable?: boolean}} criteria
 */
export function findNodes(snapshot, criteria = {}) {
  const needle = criteria.textIncludes?.toLowerCase();
  return (snapshot?.nodes ?? []).filter((node) => {
    if (criteria.viewId !== undefined && node.viewId !== criteria.viewId) return false;
    if (criteria.viewIdIncludes !== undefined && !node.viewId.includes(criteria.viewIdIncludes)) return false;
    if (needle !== undefined && !`${node.text} ${node.description}`.toLowerCase().includes(needle)) return false;
    if (criteria.clickable !== undefined && node.clickable !== criteria.clickable) return false;
    if (criteria.scrollable !== undefined && node.scrollable !== criteria.scrollable) return false;
    return true;
  });
}

/** The four browsing controls shown over any approved app, in quadrant order. */
export const BROWSE_TILE_IDS = Object.freeze(['up', 'back', 'down', 'controls']);

/**
 * Tile ids in the order the overlay draws them (quadrants: top-left, top-right, bottom-left,
 * bottom-right): only the choices, so that no more than four tiles are ever on screen, or the
 * four browsing controls when there are none. Use with tileAt() to map a normalised gaze point.
 */
export function tileIds(choices) {
  return choices.length ? choices.map((choice) => choice.id) : [...BROWSE_TILE_IDS];
}

/**
 * Tile in the screen quadrant under normalised coordinates (0..1). The grid is always 2×2, so a
 * tile keeps its quadrant whatever the number of choices; an empty quadrant gives null.
 */
export function tileAt(x, y, ids) {
  if (!ids.length) return null;
  const row = y < 0.5 ? 0 : 1;
  const column = x < 0.5 ? 0 : 1;
  return ids[row * 2 + column] ?? null;
}

const blockedSnapshot = (reason) => ({ status: 'blocked', reason, nodes: [] });

/**
 * @param {object} plugin The registered EyeNavOverlay Capacitor plugin.
 */
export function createCapabilities(plugin) {
  if (!plugin) throw new TypeError('The EyeNavOverlay plugin is required.');
  let packageName = null;
  let choiceIds = new Set();

  const reset = () => { packageName = null; choiceIds = new Set(); };
  const guard = () => (packageName ? { expectedPackage: packageName } : {});
  // A refusal that means the approved app is gone invalidates everything held on this side.
  const APP_GONE = new Set(['not_approved', 'foreground_mismatch', 'accessibility_disconnected']);
  const remember = (result) => {
    if (result && APP_GONE.has(result.reason)) reset();
    return result;
  };
  const subscribe = (event, handler) => plugin.addListener(event, handler);
  const remover = (handles) => ({ remove: async () => { await Promise.all((await Promise.all(handles)).map((handle) => handle.remove())); } });

  return {
    /** Package the last successful snapshot was taken from, or null. */
    get packageName() { return packageName; },

    /**
     * Read a coarse view of the approved foreground app. Returns { status, reason, nodes: [] }
     * when refused. Node ids are valid only for the latest snapshot.
     */
    async getForegroundSnapshot() {
      const snapshot = await plugin.getForegroundSnapshot(guard());
      if (!snapshot || snapshot.status !== 'ok') { remember(snapshot); return { ...blockedSnapshot('unavailable'), ...(snapshot ?? {}), nodes: [] }; }
      packageName = snapshot.packageName;
      return { ...snapshot, nodes: Array.isArray(snapshot.nodes) ? snapshot.nodes : [] };
    },

    /** Click or scroll one node from the latest snapshot. Re-snapshot after every call. */
    async performNodeAction({ id, action }) {
      validateNodeAction({ id, action });
      return remember(await plugin.performNodeAction({ id, action, ...guard() }));
    },

    /** Same swipe gestures as the overlay's Scroll up / Scroll down controls. */
    async scroll(direction) {
      return remember(await plugin.scroll({ direction: validateDirection(direction), ...guard() }));
    },

    /** Global Back. */
    async back() { return remember(await plugin.back(guard())); },

    /** Show at most four choices; the user confirms by selecting the same tile twice. */
    async setChoices(choices) {
      const valid = validateChoices(choices);
      const result = remember(await plugin.setChoices({ choices: valid, ...guard() }));
      if (result?.status === 'ok') choiceIds = new Set(valid.map((choice) => choice.id));
      return result;
    },

    async clearChoices() {
      const result = remember(await plugin.clearChoices(guard()));
      if (result?.status === 'ok') choiceIds = new Set();
      return result;
    },

    /** Called with { id, label, targetPackage } when the user confirms one of the current choices. */
    onChoice(handler) {
      const handle = subscribe('select', (event) => { if (event && choiceIds.has(event.id)) handler(event); });
      return remover([handle]);
    },

    /**
     * Called after an app switch, an unverifiable foreground, a declined app or an overlay stop.
     * All snapshots, node ids and choices from before are then invalid; start again from
     * getForegroundSnapshot() once the user has approved the app.
     */
    onReset(handler) {
      return remover(RESET_EVENTS.map((event) => subscribe(event, (data) => { reset(); handler({ event, ...(data ?? {}) }); })));
    },
  };
}
