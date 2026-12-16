# Workflow capabilities

Workflow modules (`mobile/src/workflows/<app>/`) observe and act on the one Android app the
user has approved in the overlay, through `capabilities.js` (types in `capabilities.d.ts`).
This page is the contract. Workflows must not call native code any other way.

```js
import { registerPlugin } from '@capacitor/core';
import { createCapabilities, findNodes } from '../capabilities.js';

const caps = createCapabilities(registerPlugin('EyeNavOverlay'));
```

Android only. The user must have started the overlay session, enabled the app's Accessibility
service, and approved the current app in the overlay prompt. A call made without all of that
resolves with `status: "blocked"`, never throws, and does nothing.

## Rules the platform enforces

- **One app.** Everything applies only to the current foreground app, and only if its package is
  on the native allow-list (`EyeNavNodePolicy.NODE_PACKAGES`: currently `com.instagram.android`
  and `com.deliveroo.orderapp`). Adding an app means editing that list natively.
- **App switch.** The app pauses, discards the overlay tiles and every held snapshot, and asks the
  user to approve the new app. `onReset` fires; discard your state and start from a new
  snapshot only after the user approves. Returning to a previously approved app does not resume
  by itself.
- **Stop / pause / Accessibility off.** Same as an app switch: nothing can be read or done until a
  new approved session exists. Nothing runs in the background without an overlay session.
- **At most four choices** at a time. More is rejected, not trimmed.
- **No text entry.** There is no keystroke API, no set-text and no long-click. Password fields
  never appear. Editable fields appear with `editable: true` and empty `text` and `description`.
- **No screen capture.** There is no screenshot API. If one is ever added it will require an
  explicit MediaProjection consent flow and will not be silent.
- Prompts for sensitive steps (pay, send, confirm an order) are the workflow's job: offer them
  as choices and never perform them from an unconfirmed or inferred input.

## API

All methods return a promise. Policy refusals resolve `{ status, reason }`; only malformed
requests (bad id, more than four choices, unknown action) reject.

`status` is `ok | blocked | stale | unsupported | error`. `reason` is `none`,
`invalid_request`, `accessibility_disconnected`, `not_approved`, `foreground_mismatch`,
`package_not_allowed`, `no_window`, `no_snapshot`, `snapshot_stale`, `node_not_found`,
`node_changed`, `action_not_supported` or `dispatch_failed`.

### `getForegroundSnapshot()`

Reads the visible, informative views of the approved app on demand.

```
{ status, reason, packageName, snapshotId, takenAt, maxAgeMs, truncated,
  screen: { width, height },
  nodes: [{ id, role, text, description, viewId, bounds: {left, top, right, bottom},
            clickable, scrollable, editable, enabled }] }
```

Limits: 150 nodes, depth 25, `text` and `description` at most 80 characters with control
characters removed. When refused, `nodes` is `[]`. Node `id` values (for example `s7n12`) are
valid only for the latest snapshot, for 30 seconds, and are discarded on any app change,
pause, stop, successful action or new snapshot. Use `findNodes(snapshot, criteria)` to filter.

### `performNodeAction({ id, action })`

`action` is `click`, `scroll_forward` or `scroll_backward`. The node must advertise the matching
capability (`clickable` or `scrollable`). Before acting, native code re-reads the node and
refuses with `node_changed` or `node_not_found` if its class, text, id, bounds or flags
differ from the snapshot. After any attempt the snapshot is discarded: take a new one before
the next action.

### `scroll(direction)` and `back()`

`scroll('up' | 'down')` sends the same swipe gesture as the overlay's Scroll up / Scroll down
control; `back()` sends global Back. These work for any approved app, not only allow-listed
ones, and discard the snapshot.

### `setChoices(choices)` / `clearChoices()`

`choices` is `[{ id, label }]` with at most four entries. `id` is 1 to 40 characters of
`A-Z a-z 0-9 _ . : -`, unique case-insensitively, and not one of the app's control ids (`back`,
`head`, `up`, `down`, `pause`, `stop`, `approve`, `decline`, `ask`, `menu-back`, `practice`,
`scroll_up`, `scroll_down`, or any `answer:` or `task:` prefix). `label` is trimmed to 60
characters. The overlay shows only the choices (never more than four tiles) and pauses gaze scrolling
while they are visible; Stop stays in the session notification. The user confirms by selecting a
tile twice within eight seconds (two deliberate eye holds, or two taps). `clearChoices()`
restores the four browsing quadrants (Scroll up, Back, Scroll down, Controls) and gaze scrolling.
`tileIds(choices)` and `tileAt(x, y, ids)` give the draw order and quadrant lookup used for gaze:
the grid is always 2×2, so choice *i* always sits in quadrant *i* (top-left, top-right,
bottom-left, bottom-right) and an empty quadrant selects nothing.

### Events

- `onChoice(handler)`: `{ id, label, targetPackage }` after the user confirms one of the choices
  currently shown. Selections of ids you did not set are not delivered.
- `onReset(handler)`: `{ event }` where event is `targetChanged`, `targetUnverified`,
  `targetDeclined` or `dismiss`. Discard everything you hold.

Both return `{ remove() }`.

## Writing a workflow

1. Take a snapshot. If `status !== 'ok'`, stop and tell the user why; do not retry in a loop.
2. Derive up to four options from the snapshot (for example with `findNodes`) and call
   `setChoices`. Keep the node id for each option in memory only.
3. On `onChoice`, take a fresh snapshot, locate the node again (ids change), and call
   `performNodeAction`. Treat `stale` as "look again", not as an error to retry blindly.
4. Do not present a choice whose consequence you cannot describe in its label.

## Known limits

- Reading text and acting on nodes depends on the app exposing a useful accessibility tree.
  Apps may hide, localise or rename views at any time, so match defensively.
- Gaze selection of workflow choices needs the app shell to map gaze to `tileAt`; until that is
  wired, choices can be confirmed with the native two-tap fallback.
- None of this has been run on a physical device.

## App shell wiring

`shell.js` is the only place the shell touches the per-app controllers. On `targetApproved` for
`com.instagram.android` or `com.deliveroo.orderapp`, `main.jsx` starts a session; every reset event
(`targetChanged`, `targetDeclined`, `targetUnverified`, `dismiss`, `sessionPaused`) stops it.

- While choices are on the overlay, gaze picks a tile and two long-blink selections of the same
  tile confirm it. The top and bottom centre edge zones always scroll and never select.
- Gaze scrolling goes through the controller (`session.scroll`), because the native gaze scroll is
  paused while choices are showing. Deliveroo closes its choices, scrolls, then reopens them.
- Instagram's Send tile is the only choice routed to `confirmDeliberate()`; it exists only on the
  staged-share confirmation view.
- Only the workflow's choices are drawn (at most four), so the head-motion, Pause and Close tiles
  are not on screen while choices are showing. Stop stays in the notification.
- Not verified on a device or against the real apps; label and selector guesses are listed in each
  app's README.
