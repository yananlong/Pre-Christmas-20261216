# Instagram workflow (Android)

Self-contained module; talks to the device only through an injected adapter. `native.js` supplies that
adapter for the real native capabilities API (see "Native wiring" below).

    const wf = createInstagramWorkflow({ adapter, selectors?, headMotion? });
    await wf.getView();        // { active, mode, choices (max 4), controls, confirmation? }
    await wf.handleEvent(ev);  // { status: done|noop|unverified|blocked|stale|unsupported|error, ... }

Events: `choose` ({ id, token, deliberate? }), `gaze-scroll` ({ direction }), `back` (toolbar),
`head-tilt`, `toggle-head-motion`, `head-calibrated`, `app-changed`.

## Adapter contract (assumed; align with the shared native-actions API)

- `getForegroundSnapshot()` -> `{ packageName, validity?, stale?, approvedPackage?, viewport?, nodes[] }`,
  node = `{ id, parentId?, viewId?, text?, contentDescription?, checked?, selected?, visibleToUser?, bounds? }`.
  Node ids must stay stable while the same screen is shown.
- `performNodeAction({ id, action: 'click' })` -> `{ status: accepted|sent|blocked|stale|unsupported|error, reason? }`
- `scroll('up'|'down')` -> same result shape
- `back()` (optional) -> same result shape; otherwise an on-screen Back node is clicked.

Safety: inactive unless the package is `com.instagram.android`; post/comment Like is idempotent and verified;
sharing is staged (recipient, then confirmation, then a `deliberate` Send) and never auto-retried after dispatch;
posting comments, follow/unfollow and message text are intentionally not implemented.
Selectors in `selectors.js` are unverified guesses against real Instagram.

## Native wiring (`native.js`)

    import { createCapabilities } from '../capabilities.js';
    const ig = createInstagramNativeWorkflow(createCapabilities(registerPlugin('GlanceOverlay')));
    await ig.start();            // snapshot -> setChoices (max 4); resumes after a reset too
    ig.subscribe((u) => ...);    // u.type: view | result | paused | reset | stopped; u.status = ig.getStatus()
    await ig.scroll('down');     // gaze scrolling, never a choice
    await ig.back();             // toolbar Back
    await ig.confirmDeliberate();// the only way a share is sent
    await ig.refresh();          // look again (for example after the user approves the app)
    await ig.stop();

What the adapter translates (`createInstagramNativeAdapter`):

- Native `status: ok` becomes `accepted`; `blocked|stale|unsupported|error` pass through with a readable
  reason (the native code is kept as `code`). Unknown results are treated as errors by the workflow.
- Node `description` becomes `contentDescription`; `screen` becomes the viewport. Native nodes have no
  `parentId` (containment falls back to bounds) and no `checked`/`selected`.
- Native node ids change with every snapshot and expire after any action, so the adapter derives ids from
  role, view id, bounds and text (not the `description`, which holds Like/Liked) and maps them back to the
  native id of the latest snapshot. A click needs a snapshot taken since the previous attempt; otherwise it
  is refused locally as `stale`. Scroll and Back are refused unless the latest snapshot was Instagram.
- Native bounds are clipped to the screen, so nodes touching the top or bottom edge are marked not visible
  (`edgeGuard`, on by default). This hides some real controls near the edges rather than offering a
  half-visible one.

Controller rules:

- Choice ids sent to native are prefixed `ig:` (the workflow's `back` collides with a reserved Glance id).
  Labels are cut to 60 characters. Empty choice lists call `clearChoices`.
- A confirmed native choice becomes a `choose` event with the token of the choice that was shown, and never
  carries `deliberate`. Choosing the Send tile therefore only reports "needs a deliberate confirmation".
  The shell calls `confirmDeliberate()` for a deliberate gesture (for example a long blink on Send); it works
  only while the Send tile of the confirmation view is showing, and the workflow re-checks the token and
  recipient against a fresh snapshot. After an `error` outcome the staged share is cancelled.
- `foreground_mismatch`, `not_approved`, `accessibility_disconnected` or `package_not_allowed` from any call,
  a non-Instagram snapshot, a choice event whose `targetPackage` is not Instagram, or any `onReset` event
  stops everything: choices are cleared, ids forgotten, and nothing is clicked, scrolled or sent until
  `start()`/`refresh()` takes a new snapshot. There is no polling; the shell decides when to look again.
- One action at a time. A choice or shell call that arrives while another is running is dropped, not queued.
- Nothing is retried automatically, including stale, error and unverified outcomes.

Known limits of the native path (all unverified on a device):

- With no `checked`/`selected` in native snapshots, the shared "global Send button" path cannot confirm the
  recipient was selected and so refuses to send. Only the per-row Send button path can send.
- The Like button of a different post at identical bounds would get the same derived id; a scroll between
  showing a choice and confirming it is not detected unless the layout changes.
- Snapshots are capped at 150 nodes (`truncated`; `getStatus().truncated`). Missing nodes are not detected by
  the workflow, so a truncated Instagram tree can hide the nearer of two posts' action bars.
- Native gaze scrolling is paused while any choices are showing, which is nearly always in Instagram; the
  shell has to drive scrolling through `scroll()`.
