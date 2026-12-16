# Glance — Instagram gesture workflows (buildathon MVP)

**Scope:** One hands-free Instagram experience on Chrome: browse posts/reels, like posts, open and scroll comments, like comments, share a post/reel with a friend, and return to browsing. No comment composition, post descriptions, search, profile navigation or unrelated features.

## 1. Universal gesture mapping

| Gesture | Browsing mode | Comments mode | Recipient / confirmation mode |
| --- | --- | --- | --- |
| Look up | Previous reel/post | Previous comment; scroll up | Highlight upper option |
| Look down | Next reel/post | Next comment; scroll down | Highlight lower option |
| Look left / right | No action | No action | Highlight left / right option |
| Double blink | Like focused post/reel | Like focused comment | No action |
| Left wink | Open comments | No action | No action |
| Right wink | Open sharing menu | No action | No action |
| Long blink | Select option if present | Select option if present | Select highlighted option |
| Head tilt (when enabled) or toolbar Back (either mode) | Go back one stage (if available) | Close comments | Go back one stage |
| Natural blink | Ignore | Ignore | Ignore |

Head tilt is the universal Back gesture when Head motion is on, not a scroll gesture. The persistent toolbar Back control is available in either mode and performs the same context-specific action. Every gesture is interpreted according to the active mode.

### Persistent controls and Head motion switch

Show a user-facing **Head motion: On / Off** switch and a context-aware **Back** control in a fixed Glance toolbar reserved outside the Instagram content area. Keep the toolbar visible above every screen and overlay, including comments, recipient pages and sharing confirmation. It must remain reachable without replacing, covering or borrowing a content tile. Disable Back visibly when there is no prior stage; keep the Head motion switch available.

To use either toolbar control, gaze at it until its focus is stable, which latches the target before eye closure. Then hold either eye closed for 700 ms and reopen it to confirm; releasing sooner cancels. Both eyes do not need to close together, and the other eye is never required. Show a hold-progress cue. While a toolbar control has exclusive focus, consume this targeted closure only when the 700 ms threshold is reached and the eye reopens; suppress wink, double-blink, long-blink and other underlying actions. A shorter natural blink has no effect. Outside toolbar focus, keep the existing gesture mappings. Show focus and confirmation feedback.

The Head motion switch changes only whether head tilt is an active input; switching it does not navigate or change the current mode. Gaze and blink controls stay available when it is off. Turning it back on may require neutral-head calibration; suppress tilt actions until calibration completes. Toolbar Back always matches the head-tilt result for the current screen or overlay.

## 2. Master decision tree

```mermaid
graph TD
 A[Instagram feed / reels] --> B{Gesture}
 B -->|Look up| C[Previous post]
 B -->|Look down| D[Next post]
 B -->|Double blink| E[Like post]
 B -->|Left wink| F[Open comments]
 B -->|Right wink| G[Open sharing menu]
 B -->|Head tilt (when enabled) or toolbar Back (either mode)| H[Previous screen if available]
 B -->|Gaze-focus Head motion switch + 700 ms single-eye hold and release| T[Toggle Head motion; preserve current screen]
 C --> A
 D --> A
 E --> A
 F --> I[Comments mode]
 G --> J[Recipient selection mode]
 I -->|Head tilt (when enabled) or toolbar Back (either mode)| A
 J -->|Head tilt (when enabled) or toolbar Back (either mode)| A
```

## 3. Liking a post/reel

```mermaid
graph TD
 A[Viewing post or reel] -->|Double blink| B{Already liked?}
 B -->|No| C[Like the focused post]
 B -->|Yes| D[Keep existing like]
 C --> E[Verify liked state and show heart feedback]
 E --> F[Resume browsing]
 D --> F
```

Like is idempotent: never toggle off an existing like. If the post or its like state cannot be identified reliably, do nothing and show feedback.

## 4. Comments decision tree

```mermaid
graph TD
 A[Comments opened] --> B{Gesture}
 B -->|Look up| C[Previous comment]
 B -->|Look down| D[Next comment]
 B -->|Double blink| E{Focused comment already liked?}
 B -->|Head tilt (when enabled) or toolbar Back (either mode)| F[Close comments]
 C --> G[Scroll and update focused comment]
 D --> G
 E -->|No| H[Like focused comment]
 E -->|Yes| I[Keep existing like]
 H --> J[Verify liked state]
 G --> A
 J --> A
 I --> A
 F --> K[Resume browsing original post]
```

### Comment focus

- On opening comments, focus the first visible comment and visibly highlight it (outline or subtle background).
- Looking up/down moves focus by one comment and scrolls the comments container as required; do not scroll the underlying feed.
- Double blink likes only the focused comment, not the post. Do not act if the focused comment is missing, stale or ambiguous.
- At the first/last available comment, remain in comments mode; load further comments if available.
- With Head motion on, head tilt closes comments; toolbar Back does so in either mode. Both restore the original post/reel and browsing mode.

## 5. Sharing decision tree

```mermaid
graph TD
 A[Viewing post or reel] -->|Right wink| B[Choose recipient]
 B --> C[Friend 1]
 B --> D[Friend 2]
 B --> E[Friend 3]
 B --> F[More friends]
 F --> B
 C --> G[Confirm sharing]
 D --> G
 E --> G
 G -->|Long blink on Send| H[Send original post]
 G -->|Head tilt (when enabled) or toolbar Back (either mode)| B
 G -->|Cancel| A
 B -->|Head tilt (when enabled) or toolbar Back (either mode)| A
 H --> I{Verified sent?}
 I -->|Yes| J[Show success]
 I -->|No / unknown| K[Show failure or unknown status; no automatic resend]
 J --> A
 K --> G
```

### Four-tile recipient overlay

| Friend 1 | Friend 2 |
| --- | --- |
| Friend 3 | More friends |

Look at a tile to highlight it; long blink to select. More friends shows the next available recipients; with Head motion on, head tilt returns to the previous recipient page, or to browsing from the first page. Toolbar Back performs the same return in either mode. For the demo, three preconfigured, verified friends are sufficient; omit More friends if there are no additional recipients.

### Confirmation overlay

Display the actual selected username and the original post/reel being shared.

| Send | Back | Cancel |
| --- | --- | --- |

Only a deliberate long blink on Send authorises transmission. Head tilt when enabled, or toolbar Back in either mode, returns to recipient selection; Cancel returns to browsing without sending. Revalidate the original post and recipient before sending. Never infer a recipient or silently send; report success only after verification. If status is unknown, do not retry automatically.

## 6. Mode transitions (single source of truth)

```mermaid
stateDiagram-v2
 [*] --> Browsing
 Browsing --> Comments: Left wink
 Comments --> Browsing: Head tilt when enabled / toolbar Back either mode
 Browsing --> Recipients: Right wink
 Recipients --> Browsing: Head tilt when enabled / toolbar Back either mode on first page
 Recipients --> Recipients: More friends / Back one page by head tilt or toolbar
 Recipients --> Confirmation: Long blink on friend
 Confirmation --> Recipients: Head tilt when enabled / toolbar Back either mode
 Confirmation --> Browsing: Cancel / verified send
 Confirmation --> Confirmation: Send failed or unknown
 note right of Browsing: Persistent toolbar keeps Head motion On/Off and context-aware Back reachable in every state. Toggling preserves the current state; Back works in either head-motion mode.
```

**Implementation contract:** keep one active mode at a time. Capture the original post when entering Comments or Recipients; preserve it on return. While an overlay is open, suppress feed scrolling, post likes and other mode-entry gestures. During action execution, suppress further gestures until the action settles. If the current UI changes unexpectedly, invalidate stale focus/recipient and resynchronise before acting.

## 7. Gesture detection guardrails

Starting values for calibration and testing, not measured production thresholds:

| Gesture | Initial threshold |
| --- | --- |
| Gaze scroll / focus | Hold for 500 ms |
| Double blink | Two deliberate blinks within 600 ms |
| Wink | One eye held closed for 350 ms |
| Long blink | Either eye held closed for at least 700 ms; deliberate, then release |
| Head tilt (only when enabled) | 20 degrees from calibrated neutral for 500 ms |
| Toolbar Back / Head motion switch | Stable pre-blink gaze, hold either eye closed for 700 ms, then release to confirm; earlier release cancels |
| Action cooldown | 800 ms |

Classify a deliberate one-eye closure of 350–699 ms as a wink and one reaching 700 ms as a long blink. Buffer the sequence as needed to distinguish a double blink; each sequence dispatches exactly one class and one action. A focused toolbar control exclusively consumes its targeted closure only after 700 ms and on release; an earlier release cancels, and no wink, double blink or long-blink action is also dispatched. Require release or neutral gaze before repeating; suppress actions during low tracking confidence. Tune thresholds for the demo user. Natural blinks shorter than the thresholds must not produce actions.

## 8. Acceptance tests / live demo

- [ ] Scroll down through reels, then up to a previous reel.
- [ ] Double blink to like a reel; repeat and verify it remains liked.
- [ ] Left wink to open comments without changing the current reel.
- [ ] Look down and up to scroll and visibly change comment focus.
- [ ] Double blink to like the focused comment; verify the post's like state is unchanged.
- [ ] Tilt head to close comments and return to the original reel.
- [ ] Right wink to open sharing; gaze at a friend and long blink to select.
- [ ] Tilt head from confirmation to return to recipients; select again.
- [ ] Turn Head motion off with a deliberate 700 ms one-eye hold and release on the toolbar; verify the screen and mode do not change and gaze/blink navigation remains available.
- [ ] Open comments and sharing with Head motion off; use toolbar Back to close comments, return from recipient pages and return from confirmation, verifying the same destinations as head tilt. Confirm toolbar Back also remains available when Head motion is on.
- [ ] Turn Head motion back on with a deliberate 700 ms one-eye hold and release; complete neutral calibration before using tilt again.
- [ ] Long blink on Send and verify sharing succeeds, then resume browsing.
- [ ] Cancel or use head tilt (when enabled) / toolbar Back (either mode) to leave sharing without sending.
- [ ] Natural blinks and sustained head tilt (when enabled) do not trigger unintended or repeated actions; toolbar confirmations do not also trigger wink actions.

**Demo success:** complete the full browsing → like → comments → comment like → back → share → browsing sequence without touching the keyboard or mouse.

**Status:** This document specifies intended behaviour, not implemented or tested functionality. Prioritise a reliable end-to-end flow over additional features.
