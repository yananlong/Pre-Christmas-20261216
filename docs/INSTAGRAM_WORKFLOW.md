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
| Head tilt | Go back one stage (if available) | Close comments | Go back one stage |
| Natural blink | Ignore | Ignore | Ignore |

Head tilt is the universal Back gesture, not a scroll gesture. Every gesture is interpreted according to the active mode.

## 2. Master decision tree

```mermaid
graph TD
 A[Instagram feed / reels] --> B{Gesture}
 B -->|Look up| C[Previous post]
 B -->|Look down| D[Next post]
 B -->|Double blink| E[Like post]
 B -->|Left wink| F[Open comments]
 B -->|Right wink| G[Open sharing menu]
 B -->|Head tilt| H[Previous screen if available]
 C --> A
 D --> A
 E --> A
 F --> I[Comments mode]
 G --> J[Recipient selection mode]
 I -->|Head tilt| A
 J -->|Head tilt| A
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
 B -->|Head tilt| F[Close comments]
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
- Head tilt closes comments and restores the original post/reel and browsing mode.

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
 G -->|Head tilt or Back| B
 G -->|Cancel| A
 B -->|Head tilt| A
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

Look at a tile to highlight it; long blink to select. More friends shows the next available recipients; head tilt returns to the previous recipient page, or to browsing from the first page. For the demo, three preconfigured, verified friends are sufficient; omit More friends if there are no additional recipients.

### Confirmation overlay

Display the actual selected username and the original post/reel being shared.

| Send | Back | Cancel |
| --- | --- | --- |

Only a deliberate long blink on Send authorises transmission. Back/head tilt returns to recipient selection; Cancel returns to browsing without sending. Revalidate the original post and recipient before sending. Never infer a recipient or silently send; report success only after verification. If status is unknown, do not retry automatically.

## 6. Mode transitions (single source of truth)

```mermaid
stateDiagram-v2
 [*] --> Browsing
 Browsing --> Comments: Left wink
 Comments --> Browsing: Head tilt
 Browsing --> Recipients: Right wink
 Recipients --> Browsing: Head tilt on first page
 Recipients --> Recipients: More friends / back one page
 Recipients --> Confirmation: Long blink on friend
 Confirmation --> Recipients: Head tilt / Back
 Confirmation --> Browsing: Cancel / verified send
 Confirmation --> Confirmation: Send failed or unknown
```

**Implementation contract:** keep one active mode at a time. Capture the original post when entering Comments or Recipients; preserve it on return. While an overlay is open, suppress feed scrolling, post likes and other mode-entry gestures. During action execution, suppress further gestures until the action settles. If the current UI changes unexpectedly, invalidate stale focus/recipient and resynchronise before acting.

## 7. Gesture detection guardrails

Starting values for calibration and testing, not measured production thresholds:

| Gesture | Initial threshold |
| --- | --- |
| Gaze scroll / focus | Hold for 500 ms |
| Double blink | Two deliberate blinks within 600 ms |
| Wink | One eye held closed for 350 ms |
| Long blink | Both eyes held closed for 700 ms |
| Head tilt | 20 degrees from calibrated neutral for 500 ms |
| Action cooldown | 800 ms |

Distinguish wink, double blink and long blink so one sequence cannot dispatch multiple actions. Require neutral gaze/head position or release before repeating a gesture; suppress action during low tracking confidence. Tune thresholds for the demo user. Natural blinks must not produce actions.

## 8. Acceptance tests / live demo

- [ ] Scroll down through reels, then up to a previous reel.
- [ ] Double blink to like a reel; repeat and verify it remains liked.
- [ ] Left wink to open comments without changing the current reel.
- [ ] Look down and up to scroll and visibly change comment focus.
- [ ] Double blink to like the focused comment; verify the post's like state is unchanged.
- [ ] Tilt head to close comments and return to the original reel.
- [ ] Right wink to open sharing; gaze at a friend and long blink to select.
- [ ] Tilt head from confirmation to return to recipients; select again.
- [ ] Long blink on Send and verify sharing succeeds, then resume browsing.
- [ ] Cancel or head tilt out of sharing without sending.
- [ ] Natural blinks and sustained head tilt do not trigger unintended or repeated actions.

**Demo success:** complete the full browsing → like → comments → comment like → back → share → browsing sequence without touching the keyboard or mouse.

**Status:** This document specifies intended behaviour, not implemented or tested functionality. Prioritise a reliable end-to-end flow over additional features.
