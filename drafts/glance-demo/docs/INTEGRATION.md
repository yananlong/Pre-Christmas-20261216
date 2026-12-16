# Integrating Wink Wink, Nudge Nudge

This guide is for whoever is wiring Wink Wink, Nudge Nudge into the eye-tracking system and the agent backend.
Read time is about 5 minutes.

## What Wink Wink, Nudge Nudge is now

There are two choices on the first screen:

| | Meaning | What happens |
|---|---|---|
| **Ask** | "Get something done" | The agent suggests actions on the current page. The user picks one and confirms, then the agent does it with its steps visible. |
| **Tell** | "Say something" | The agent suggests topics from the page. The user picks one and sees a factual draft. They can **add a feeling** if they want, then send. |

Feelings are not asked up front. They're an optional step on the review screen. The draft starts with
facts only, and a feeling word goes in only if the user chooses one.

```
home ─┬─ Ask  → ask (agent actions) → confirm → run → done
      └─ Tell → tell (agent topics) → review ─┬─ Send → run → done
                                              └─ Add feeling → tone (4 families) → shade (3 strengths) → review
```

## The three pieces

```
src/
  GlanceUI.jsx    The UI: every screen and the flow. No tracker or backend imports. ← drop this in
  Grid.jsx        Visual-system primitives: Grid, Cell, Panel, Back, Option, Primary
  dwell.jsx       Selection engine: dwell + long blink, grace/refractory/re-arm, 2×2 & 3×3 hit-testing
  content.js      The 12 feeling words and their colours (fixed; see DESIGN-SYSTEM.md)
  agent.js        Agent INTERFACE (documented at the top) + createMockAgent() with demo data
  glance.css      All styles
  App.jsx         Demo shell only: react-gaze-tracker, calibration, mouse fallback, keys, debug panel
  Calibration.jsx Calibration journey and distance meter (demo shell)
```

To embed the board, take `GlanceUI.jsx`, `Grid.jsx`, `dwell.jsx`, `content.js` and `glance.css`, plus the Inclusive Sans
font (see `index.html`). Then give it an **input** and an **agent**:

```jsx
import { GlanceUI } from "./GlanceUI.jsx";

const input = useRef(null);
input.current = {
  mode: "eyes",                       // "eyes" → hit-test by grid cell; "mouse" → element under the pointer
  getPoint: () => latestGazeOrNull(), // {x, y} in viewport px. Return null when stale (>300 ms) or during a blink.
  getQuadrant: () => q,               // optional, 0..3 (TL, TR, BL, BR): your tracker's own quadrant. Used on 2×2 screens.
  getBlink: () => p,                  // optional, 0..1 long-blink progress (drawn on the target being looked at)
};

<GlanceUI ref={ui} grid={2} input={input} agent={agent} onEvent={log} headerRight={yourStatus} />

// When your tracker detects a long blink:
ui.current.select();
```

- **`grid`** is `3` (chosen) or `2`. It sets the size of the **list screens** (Ask actions, Tell topics). Decision screens
  (home, confirm, review, feeling, done) are always 2 × 2. This is how we test the two versions.
- **`input`** is read every animation frame through the ref, so updating `input.current` never re-renders.
- **On a 3 × 3**, cells come from `getPoint()` relative to the grid's box, with 8% hysteresis. On a 2 × 2,
  `getQuadrant()` is used if you supply it. Otherwise the point is used too.
- **`onEvent`** receives `{type:"screen", screen}` and `{type:"select", screen, choice, ms}`. `ms` is the time from
  entering the screen to selecting, which is useful for comparing 2 × 2 with 3 × 3.

### Selection timing (in `dwell.jsx`)

| Rule | Value |
|---|---|
| Dwell to select | 1.2 s, or 1.5 s on the feeling screens |
| Long blink | Set by the tracker. `react-gaze-tracker` defaults to 500 ms. Selects whatever was looked at in the last 1.5 s. |
| Grace | Looking away for under 250 ms doesn't reset progress |
| Refractory | 600 ms after any selection |
| Re-arm | After a dwell selection, gaze must move 150 px before a new dwell starts. A resting gaze never selects twice. |

## The agent contract

This is the part that connects to H. The full contract is documented at the top of `src/agent.js`. Summary:

```ts
suggest(kind: "actions" | "topics", { limit }) => Promise<{ id, label, detail? }[]>
draft({ topicId, feeling })                     => Promise<{ before, word, after, text }>
run(task, { onStep, signal })                   => Promise<{ ok }>
//   task   = { kind: "action", item } | { kind: "send", text }
//   onStep = (steps: { label, state: "todo" | "doing" | "done" }[]) => void   (full list, each update)
//   signal = AbortSignal: the user chose Stop
```

| UI moment | Call | Notes for the H backend |
|---|---|---|
| Ask screen opens | `suggest("actions", {limit: 3 or 8})` | Rank by likelihood. Every option must be doable on the current page. `label` is 1–3 words; `detail` is a fact copied from the page. |
| Tell screen opens | `suggest("topics", …)` | Same rules. |
| Review shows, or the feeling changes | `draft({topicId, feeling})` | Facts only from the page. `feeling` is `null` or one of the 12 words, used verbatim. Return `word` separately so the UI can highlight it. |
| Do it / Send | `run(task, …)` | Stream progress through `onStep`. Stop aborts `signal`. Nothing is typed or submitted before this call. |

**The legacy key must stay on a server.** The real agent runs in the browser as a thin `fetch` wrapper around your
server routes, and those routes call `example.invalid`. The legacy key never ships to the client. The mock agent
(`createMockAgent`) shows the exact shapes, with realistic delays.

## Run the demo

```bash
cd packages/react-gaze && npm install
cd ../../drafts/glance-demo && npm install && npm run dev    # http://localhost:5200
```

- **Keys:**
  - **M** switches between mouse and eyes
  - **G** switches between 2 × 2 and 3 × 3
  - **C** calibrates
  - **F** goes fullscreen
  - **R** returns home
  - **D** opens the debug panel, which logs time-to-select per choice
- **URL parameters:**
  - `?grid=2` (the default is 3 × 3)
  - `?screen=home|ask|tell|confirm|run|review|feeling|tone|shade|done` opens a screen with stand-in data
  - `?cal=intro|route|result`
- **Automated flow test:** see `tests/flow-cdp.mjs`. It drives the UI in mouse mode through headless Chrome.

## Known limits

- The feeling map has no Back button, because all four quadrants are the mood model. Choosing any family leads to a
  screen whose Back returns to the message.
- A feeling can be changed but not removed. To start without one, go Back and pick the topic again.
- There is no "More" paging yet. The agent returns at most `grid² − 1` options, ranked.
- Tell sends to the current page, such as a support form. Choosing a recipient (email, a person) is a later step.
- 3 × 3 accuracy with webcam gaze is untested. Calibration is scored on quadrants.
