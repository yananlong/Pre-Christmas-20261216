# Glance — Deliveroo gesture workflows (buildathon MVP)

**Scope:** One hands-free Deliveroo web experience on Chrome: browse restaurants, choose a restaurant, scroll its menu, choose a meal, configure required options, add to basket, and review the order. The demo ends at checkout review without placing a paid order. This is a proposed interaction specification, not a claim about implemented functionality or Deliveroo's current DOM.

## 1. Universal gesture mapping

| Gesture | Restaurant / menu browsing | Meal options / basket / checkout |
| --- | --- | --- |
| Look up | Previous restaurant or meal; scroll up | Previous option or basket item; scroll up if needed |
| Look down | Next restaurant or meal; scroll down | Next option or basket item; scroll down if needed |
| Look left / right | Highlight a visible tile when using a grid | Highlight left / right choice |
| Double blink | Quick-add focused meal; no action on restaurant list | No action |
| Left wink | Open focused restaurant or meal details | No action |
| Right wink | Open basket | Open basket from meal details; otherwise no action |
| Long blink | Select focused restaurant / meal | Select highlighted option or confirm action |
| Head tilt (when enabled) or toolbar Back (either mode) | Go back one stage | Go back one stage |
| Natural blink | Ignore | Ignore |

Keep the same interaction grammar as Instagram: gaze navigates, long blink selects, left wink opens the focused item's details, right wink opens an action panel, and head tilt goes back when Head motion is on. Toolbar Back performs the same context-specific action in either mode. Double blink is a context-specific quick positive action: on Instagram it likes, on Deliveroo it adds a meal to the basket. Display this difference in the mode hint. Never use double blink to place an order.

### Persistent controls and Head motion switch

Show a user-facing **Head motion: On / Off** switch and a context-aware **Back** control in a fixed Glance toolbar reserved outside the Deliveroo content area. Keep the toolbar visible above every screen and overlay, including meal options, meal review, basket editing and checkout review. It must remain reachable without replacing, covering or borrowing a restaurant, meal, option or basket-item tile. Disable Back visibly when there is no prior stage; keep the Head motion switch available.

To use either toolbar control, gaze at it until its focus is stable, which latches the target before eye closure. Then hold either eye closed for 700 ms and reopen it to confirm; releasing sooner cancels. Both eyes do not need to close together, and the other eye is never required. Show a hold-progress cue. While a toolbar control has exclusive focus, consume this targeted closure only when the 700 ms threshold is reached and the eye reopens; suppress wink, double-blink, long-blink and other underlying actions. A shorter natural blink has no effect. Outside toolbar focus, keep the existing gesture mappings. Show focus and confirmation feedback.

The Head motion switch changes only whether head tilt is an active input; switching it does not navigate or change the current mode. Gaze and blink controls stay available when it is off. Turning it back on may require neutral-head calibration; suppress tilt actions until calibration completes. Toolbar Back always matches the head-tilt result for the current screen or overlay.

## 2. Master decision tree

```mermaid
graph TD
 A[Deliveroo restaurant list] --> B{Gesture}
 B -->|Look up| C[Previous restaurant]
 B -->|Look down| D[Next restaurant]
 B -->|Left wink or long blink| E[Open focused restaurant]
 B -->|Right wink| F[Open basket]
 C --> A
 D --> A
 E --> G[Restaurant menu]
 G -->|Look up or down| H[Move meal focus and scroll]
 H --> G
 G -->|Left wink or long blink| I[Meal details and options]
 G -->|Double blink| J[Quick-add meal tree]
 J --> G
 G -->|Right wink| F
 G -->|Head tilt (when enabled) or toolbar Back (either mode)| A
 G -->|Gaze-focus Head motion switch + deliberate 700 ms single-eye hold| M[Toggle Head motion; preserve current screen]
 I -->|Head tilt (when enabled) or toolbar Back (either mode)| G
 F --> K[Basket review tree]
```

## 3. Restaurant browsing

```mermaid
graph TD
 A[Restaurant list] --> B[Highlight first visible restaurant]
 B --> C{Gesture}
 C -->|Look up| D[Previous restaurant]
 C -->|Look down| E[Next restaurant]
 D --> B
 E --> B
 C -->|Left wink or long blink| F[Open highlighted restaurant]
 C -->|Right wink| G[Open basket]
 C -->|Head tilt (when enabled) or toolbar Back (either mode)| H[Return to previous screen if available]
 F --> I[Focus first available menu item]
```

Use the existing delivery location and an already signed-in demo account where possible. For a two-hour build, start with the restaurant list or a preselected restaurant; cuisine filters, address entry, search and login are out of scope.

## 4. Meal browsing and quick-add tree

```mermaid
graph TD
 A[Restaurant menu] --> B{Gesture}
 B -->|Look up| C[Previous meal]
 B -->|Look down| D[Next meal]
 B -->|Left wink or long blink| E[Open meal details]
 B -->|Double blink| F{Meal available and no required choices?}
 B -->|Right wink| G[Open basket]
 B -->|Head tilt (when enabled) or toolbar Back (either mode)| H[Return to restaurant list]
 C --> I[Scroll and highlight focused meal]
 D --> I
 I --> A
 F -->|Yes| J[Add one serving]
 F -->|Required choices| E
 F -->|Unavailable or unknown| K[Show feedback; no add]
 J --> L[Verify basket quantity change]
 L --> A
 K --> A
```

Focus must identify a real, available meal from the current restaurant, including its name and price. Never guess modifiers or silently switch restaurants if the basket contains food from another restaurant. If the existing basket conflicts, show the conflict and leave it unchanged.

## 5. Meal customisation decision tree

```mermaid
graph TD
 A[Meal details] --> B{Required options remaining?}
 B -->|Yes| C[Show next required option group]
 C --> D[Highlight option with gaze]
 D -->|Long blink| E[Select option and validate]
 E --> B
 B -->|No| F[Review meal and total price]
 F --> G[Add to basket]
 F --> H[Edit options]
 F --> I[Cancel]
 H --> C
 G -->|Long blink| J[Add one configured meal]
 J --> K{Verified added?}
 K -->|Yes| L[Show success and return to menu]
 K -->|No or unknown| F
 I --> M[Return to menu without adding]
 C -->|Head tilt (when enabled) or toolbar Back (either mode)| N[Previous option group or menu]
 F -->|Head tilt (when enabled) or toolbar Back (either mode)| N
```

### Example option overlay (illustrative only)

| Regular | Large |
| --- | --- |
| Other available size | More options |

Display actual available choices, labels and surcharges from the restaurant; never invent options. Render up to four choices per page. If fewer exist, show fewer. Gaze highlights an option; long blink selects it. With Head motion on, head tilt returns to the preceding group or closes the meal details; toolbar Back does so in either mode. Required multi-select groups must enforce the displayed minimum and maximum. Optional extras default to none unless the site requires a selection.

### Meal review overlay

Show restaurant, meal name, selected modifiers, quantity and actual total price before the user selects Add to basket.

| Add to basket | Edit options |
| --- | --- |
| Cancel | Back |

Quick-add is permitted only when the item is unambiguous and all required options are already satisfied without guessing. One gesture adds at most one serving. Do not automatically retry an ambiguous add result.

## 6. Basket and checkout decision tree

```mermaid
graph TD
 A[Open basket] --> B{Basket empty?}
 B -->|Yes| C[Show empty basket]
 C -->|Head tilt (when enabled) or toolbar Back (either mode)| D[Return to previous screen]
 B -->|No| E[Show items, quantities and available total]
 E --> F[Review items]
 E --> G[Edit focused item]
 E --> H[Review checkout]
 E --> I[Continue browsing]
 F -->|Look up or down| J[Scroll and highlight basket item]
 J --> F
 F -->|Head tilt (when enabled) or toolbar Back (either mode)| E
 G --> K[Increase / decrease / remove]
 K --> L[Preview and confirm change]
 L -->|Long blink on Confirm| M[Apply and verify change]
 L -->|Head tilt (when enabled) or toolbar Back (either mode)| G
 M --> E
 H --> N[Review address, delivery estimate, fees and final total]
 N --> O[Demo complete - no paid order placed]
 N -->|Head tilt (when enabled) or toolbar Back (either mode)| E
 I --> D
 E -->|Head tilt (when enabled) or toolbar Back (either mode)| D
```

### Basket overlay

| Review items | Edit item |
| --- | --- |
| Review checkout | Continue browsing |

Basket item actions require a known focused item; removal requires confirmation. Verify quantities and totals after changes. If checkout cannot be opened without an account, delivery address or other prerequisite, stop at basket review and show the blocker.

### Checkout boundary

Show the actual restaurant, selected items and options, delivery address, fees, estimated delivery time and final total when available. Do not invent missing values. For this buildathon MVP, stop at review: no clicking Place order, payment authorisation or submission of a paid order. A future purchase flow would require separate explicit confirmation of the exact order, address and total, with no automatic retry.

## 7. Mode transitions (single source of truth)

```mermaid
stateDiagram-v2
 [*] --> Restaurants
 Restaurants --> Menu: Select restaurant
 Menu --> Restaurants: Head tilt when enabled / toolbar Back either mode
 Menu --> MealDetails: Select meal / required options
 MealDetails --> MealDetails: Choose options / back one group
 MealDetails --> Menu: Head tilt when enabled / toolbar Back either mode at root / verified add / cancel
 Menu --> Menu: Scroll / verified quick-add
 Restaurants --> Basket: Right wink
 Menu --> Basket: Right wink
 MealDetails --> Basket: Right wink
 Basket --> PriorScreen: Head tilt when enabled / toolbar Back either mode / continue browsing
 Basket --> BasketItems: Review items
 BasketItems --> Basket: Head tilt when enabled / toolbar Back either mode
 Basket --> EditItem: Edit focused item
 EditItem --> Basket: Verified change / head tilt when enabled or toolbar Back either mode at root
 Basket --> CheckoutReview: Review checkout
 CheckoutReview --> Basket: Head tilt when enabled / toolbar Back either mode
 note right of Restaurants: Persistent toolbar keeps Head motion On/Off and context-aware Back reachable in every state. Toggling preserves the current state; Back works in either head-motion mode.
```

**Implementation contract:** one active mode at a time. Preserve restaurant, meal focus, scroll position and previous screen in a navigation stack. While an overlay is open, suppress underlying scrolling and quick-add. Head tilt when enabled, or toolbar Back in either mode, closes the topmost overlay or returns to the previous state; require release before repeating, and require neutral head position only when Head motion is on. Lock gestures during actions; revalidate live UI state before changing the basket. Never report success unless the UI confirms it.

## 8. Gesture detection guardrails

Use the same starting values as `INSTAGRAM_WORKFLOW.md`; tune to the demo user, not as production guarantees.

| Gesture | Initial threshold |
| --- | --- |
| Gaze scroll / focus | Hold for 500 ms |
| Double blink | Two deliberate blinks within 600 ms |
| Wink | One eye held closed for 350 ms |
| Long blink | Either eye held closed for at least 700 ms; deliberate, then release |
| Head tilt (only when enabled) | 20 degrees from calibrated neutral for 500 ms |
| Toolbar Back / Head motion switch | Stable pre-blink gaze, hold either eye closed for 700 ms, then release to confirm; earlier release cancels |
| Action cooldown | 800 ms |

Ignore natural blinks and low-confidence tracking. Classify a deliberate one-eye closure of 350–699 ms as a wink and one reaching 700 ms as a long blink. Buffer the sequence as needed to distinguish a double blink; each sequence dispatches exactly one class and one action. A focused toolbar control exclusively consumes its targeted closure only after 700 ms and on release; an earlier release cancels, and no wink, double blink or long-blink action is also dispatched. Require release or neutral gaze before repeating. Show visible focus and mode-specific gesture hints at all times. Natural blinks shorter than the thresholds must not produce actions.

## 9. Acceptance tests / live demo

- [ ] Open an available restaurant using gaze and left wink or long blink.
- [ ] Scroll down and up through its meals; verify the focus follows the intended item.
- [ ] Double blink on a simple meal; verify exactly one serving is added.
- [ ] Open a second meal with required options; choose an option using gaze and long blink.
- [ ] Verify the selected modifiers and price, then add the configured meal.
- [ ] Right wink to open basket; verify correct items, quantities and total.
- [ ] Use head tilt (when enabled) or toolbar Back (either mode) to return to the menu; verify the original scroll position and meal focus are restored.
- [ ] Turn Head motion off with a deliberate 700 ms one-eye hold and release on the toolbar; verify the screen and mode do not change and gaze/blink navigation remains available.
- [ ] With Head motion off, use toolbar Back from meal options, meal review, basket and checkout review; verify each returns to the same stage as head tilt. Confirm toolbar Back also remains available when Head motion is on.
- [ ] Turn Head motion back on with a deliberate 700 ms one-eye hold and release; complete neutral calibration before using tilt again.
- [ ] Open basket again and reach checkout review without submitting a paid order.
- [ ] Verify natural blinks and sustained head tilt (when enabled) do not trigger accidental actions; toolbar confirmations do not also trigger wink or double-blink actions.

**Recommended two-hour demo:** preselect one restaurant with one simple meal and one configurable meal. Demonstrate menu scrolling → quick-add → customisation → basket review → checkout review. If time is tight, prioritise a simple meal and basket review; quantity editing and advanced option groups are secondary.

**Status:** intended behaviour only; extension code has not been changed or runtime-tested by this document.
