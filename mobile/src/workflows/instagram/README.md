# Instagram workflow (Android)

Self-contained module; talks to the device only through an injected adapter.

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
