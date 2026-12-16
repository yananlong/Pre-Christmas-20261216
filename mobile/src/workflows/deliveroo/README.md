# Deliveroo workflow (Android)

Gaze/blink control of the Deliveroo app (`com.deliveroo.orderapp`) through the shared native
capabilities (`../capabilities.js`, contract in `../README.md`).

    import { registerPlugin } from '@capacitor/core';
    import { createCapabilities } from '../capabilities.js';
    import { createDeliverooNativeWorkflow } from './native.js';

    const deliveroo = createDeliverooNativeWorkflow(createCapabilities(registerPlugin('EyeNavOverlay')));
    deliveroo.subscribe((event) => { /* { type: 'view'|'result'|'error'|'stopped', ... } */ });
    await deliveroo.start();              // { status: 'running', view } or { status: 'stopped', reason }
    await deliveroo.openChoices();        // shows at most four overlay tiles (pauses gaze scrolling natively)
    await deliveroo.scroll('down');       // gaze-edge scroll, separate from the tiles, refused while tiles are open
    await deliveroo.stop();               // clears the tiles, drops the native listeners

Files: `index.js` (workflow, device access only through an injected adapter), `screens.js` (screen
analysis), `native.js` (adapter plus controller for the real native API).

## What `native.js` does

- Translates native results (`status: ok|blocked|stale|unsupported|error` plus `reason`) to what the
  workflow expects, and `description` to `contentDescription`. Native `ok` is the only success.
- Native node ids (`s7n12`) change with every snapshot, so the workflow gets ids derived from the node
  (class, view id, label, bounds) and the adapter maps them back to the latest native id when clicking.
  A node that moved or changed is simply gone: the click is refused as `stale`.
- Overlay tile ids are the workflow ids with a `dv-` prefix (the bare id `back` is reserved by the app).
  Only an allow-list of workflow ids can ever become tiles; more than four tiles is refused, never trimmed.
- A confirmed tile (`onChoice`) becomes a workflow `choose` event; the workflow re-reads the screen,
  re-checks the choice and clicks. Removing a basket item then shows two tiles, "Confirm: ..." and
  "Cancel"; nothing is clicked until Confirm.
- `onReset` (app switch, unverified, declined, dismiss), a non-Deliveroo foreground and a native
  `foreground_mismatch`, `not_approved`, `accessibility_disconnected` or `package_not_allowed` all stop the
  controller, clear the tiles and discard the workflow state. A new `start()` begins fresh. There is no retry loop.
- `stale` is reported and the tiles are refreshed from a new snapshot; `unsupported` is reported;
  `error` (outcome unknown) closes the choices so the user must reopen them. No action is ever retried.

## Safety rules (enforced twice: in the workflow and again in the adapter/controller)

- Only the current foreground app, only Deliveroo. The adapter refuses click, scroll and back unless the
  last snapshot was Deliveroo, and passes none of another app's nodes on.
- Only the plain `click` node action is ever sent: no node scrolling, long click or text entry.
- Placing an order, payment, address changes, cards, tips, promo codes and replacing the basket are
  never offered or clicked. On a checkout screen the adapter refuses every node click, so the only thing
  the user can do from the app, there is Back. "Review checkout" on the basket only navigates; the user places
  the order themselves on the phone.
- Removing a basket item needs a second explicit confirm (the workflow allows 8 s from the question).

## Guesses (never checked against the real app)

All of these are heuristics about Deliveroo's accessibility labels, kept in `DEFAULT_PATTERNS`
(`screens.js`, overridable through the `patterns` option):

- screen detection: restaurant cards by "25-35 min" style labels, menu items by a price, the item screen
  by an "Add 1 to basket" button, the basket by a "Basket" title plus "Go to checkout", checkout by a
  "Place order" style control, conflict by "different restaurant" / "start new basket";
- Back ("Back", "Navigate up"), basket entry ("View basket"), quick add ("Add"), remove ("Remove ...") labels;
- basket line items as "1 x Item", and the human-only word lists (order, pay, address, card, tip, promo).

Also assumed: Deliveroo exposes useful `text` or `description` on cards and buttons; menu item and
"Add" nodes are related by bounds (native has no parent id); option screens use `RadioButton` or
`CheckBox` classes. Native has no `checked` state, so choosing an option is reported as "sent" with a note
that the screen does not confirm it.

## Not wired / not tested

- Not mounted in the app shell, and never run on a device or against the real Deliveroo app.
- The shell must call `refresh()` after the screen changes (for example after scrolling) to refresh the tiles.
- Native gives about 8 s between the two selections of one tile, and the workflow's confirmation window is
  also 8 s, so the Confirm tile can expire; that fails closed ("Nothing is waiting for that confirmation").
