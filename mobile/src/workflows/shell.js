// Glue between the app shell (main.jsx) and the per-app workflow controllers.
//
// The shell only knows one thing: "a workflow session for this package, if there is one". The
// session hides the differences between apps (Instagram shows choices straight away; Deliveroo
// opens them explicitly and refuses to scroll while they are open) behind one small surface.
//
// Plain JavaScript with no React or Capacitor import so it can be tested with `node --test`.

import { createCapabilities, MAX_CHOICES, tileAt } from './capabilities.js';
import { scrollZoneAt } from '../overlay-selection.js';
import { createInstagramNativeWorkflow, INSTAGRAM_PACKAGE } from './instagram/native.js';
import { createDeliverooNativeWorkflow, DELIVEROO_PACKAGE } from './deliveroo/native.js';

const INSTAGRAM_SEND = 'ig:send';

const APPS = {
  [INSTAGRAM_PACKAGE]: {
    create: createInstagramNativeWorkflow,
    choiceIds: (controller) => controller.getStatus().choices,
    async start(controller) { return controller.start(); },
    scroll: (controller, direction) => controller.scroll(direction),
  },
  [DELIVEROO_PACKAGE]: {
    create: createDeliverooNativeWorkflow,
    choiceIds: (controller) => controller.state.tiles.map((tile) => tile.id),
    async start(controller) {
      const started = await controller.start();
      await controller.openChoices();
      return started;
    },
    // The workflow refuses to scroll while its choices are open, so close, scroll, reopen. The
    // reopen also refreshes the tiles for the new screen.
    async scroll(controller, direction) {
      await controller.closeChoices();
      try { return await controller.scroll(direction); }
      finally { await controller.openChoices(); }
    },
  },
};

export const WORKFLOW_PACKAGES = Object.freeze(Object.keys(APPS));

export function hasWorkflow(packageName) {
  return Object.prototype.hasOwnProperty.call(APPS, packageName);
}

/**
 * Choice tile under a normalised gaze point. The gaze-scroll edge zones win over tiles, so a
 * glance at the top or bottom centre scrolls and never selects. Returns null when nothing applies.
 */
export function choiceAt(x, y, ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_CHOICES) return null;
  return scrollZoneAt(x, y) ? null : tileAt(x, y, ids);
}

/**
 * @param {string} packageName The package the user approved in the overlay.
 * @param {object} plugin The registered GlanceOverlay Capacitor plugin.
 * @param {{factories?: object}} [options] Test hook: replace the per-app controller factories.
 * @returns a session, or null when the app has no workflow.
 */
export function createWorkflowSession(packageName, plugin, options = {}) {
  if (!hasWorkflow(packageName)) return null;
  const app = APPS[packageName];
  const capabilities = createCapabilities(plugin);
  const controller = (options.factories?.[packageName] ?? app.create)(capabilities);
  const listeners = new Set();
  let ids = [];
  let stopped = false;
  const refresh = () => {
    ids = stopped ? [] : app.choiceIds(controller).slice(0, MAX_CHOICES);
    for (const listener of [...listeners]) { try { listener({ choices: ids }); } catch { /* a bad listener must not break the session */ } }
  };
  const unsubscribe = controller.subscribe((event) => {
    if (event?.type === 'stopped' || event?.type === 'reset') stopped = true;
    refresh();
  });

  return {
    packageName,
    /** Native ids of the choices currently on the overlay (at most four), in tile order. */
    choiceIds: () => ids,
    get stopped() { return stopped; },
    onChange(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    /** Start once per approval; after stop() or a reset, create a new session instead. */
    async start() {
      if (stopped) return { status: 'stopped', reason: 'This session has ended.' };
      const result = await app.start(controller);
      refresh();
      return result;
    },
    async stop() {
      stopped = true;
      try { await controller.stop(); } finally { try { unsubscribe?.(); } catch { /* already gone */ } refresh(); }
    },
    /** Gaze-edge scroll, separate from the choices. */
    async scroll(direction) {
      const result = await app.scroll(controller, direction);
      refresh();
      return result;
    },
    /**
     * A choice the user confirmed (two long-blink selections of the same tile). The overlay emits
     * it back to the workflow. The one exception is Instagram's Send tile, which has to go through
     * the deliberate path: it is only offered on the confirmation view and never from a plain dwell.
     */
    async select(id) {
      if (stopped || !ids.includes(id)) return { status: 'stale', reason: 'That choice is no longer on screen.' };
      if (packageName === INSTAGRAM_PACKAGE && id === INSTAGRAM_SEND) {
        const result = await controller.confirmDeliberate();
        refresh();
        return result;
      }
      return plugin.select({ id, expectedPackage: packageName });
    },
  };
}
