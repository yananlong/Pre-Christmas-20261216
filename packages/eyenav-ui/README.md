# eyenav-ui: the Wink Wink, Nudge Nudge design system

This is one package for every Wink Wink, Nudge Nudge surface: the full-screen Ask/Tell app, the 3 × 3 answer board that floats
over a website, and the Chrome extension. **Build new features by composing these pieces and passing data. Don't
write new CSS.** If something doesn't fit, change the system here first, so every surface gets the change.

```js
import { Overlay, EyeNavUI, Grid, Cell, Panel, Back, Option, Primary, createDoubleBlink, setSelectSound } from "eyenav-ui";
import "eyenav-ui/eyenav.css";    // tokens, components, motion: always
import "eyenav-ui/overlay.css";   // the overlay surface
import "eyenav-ui/shell.css";     // full-screen apps only (turns the page itself into Wink Wink, Nudge Nudge paper)
```

Inside a Chrome extension, load the CSS into the Shadow DOM root. The tokens are declared on `:root, :host`.

## 1. Gesture grammar

Every surface uses the same three gestures. A screen never reads raw gaze.

| Gesture | Meaning | You see | Mouse fallback |
|---|---|---|---|
| **Look** | Highlight only. It never acts. | The soft light, and the target lifts (`data-look`) | Hover |
| **Long blink** (≥ 400 ms) | **Choose** what you're looking at | A bar fills along the bottom of the target | Click |
| **Double blink** (two short blinks within 700 ms) | **Command**: navigate, switch mode, hide or show | **••** tab on that target | Double-click |
| Dwell (hold your gaze) | Also **choose**, but **only where dwell is on** | The same bar | Rest the pointer |

- **Dwell is off over websites** (`<Overlay>`), because you are reading the page behind it. It is on in
  full-screen Wink Wink, Nudge Nudge (`<EyeNavUI>`).
- Blinks act on whatever you were looking at in the last 1.5 s, because gaze drifts as the eyelids close.
- **Safety rules:**
  - Brief looks away under 250 ms don't reset a dwell.
  - There is a 600 ms pause after any choice or command.
  - After a dwell choice, gaze must move 150 px before another dwell can start.
- Every command can be undone by another double blink, so a natural double blink is cheap.

**Wiring:** call `ui.select()` on a long blink and `ui.command()` on a double blink.
`createDoubleBlink(fn)` turns the tracker's short blinks (`useGaze({ onBlink })`) into double blinks.

## 2. Fixed places

A 3 × 3 grid has nine cells, numbered in reading order:

```
 0 Back*      1            2
 3 •• prev    4            5 •• next
 6 •• Ask     7 •• Hide/Show 8 •• Tell
```

- **Bottom row, by double blink:** Ask on the left, **Hide/Show** in the middle, Tell on the right. These are the same
  on every screen that has them, and they match Home, where Ask is left and Tell is right.
- **Middle edges, by double blink:** previous and next (banks, pages).
- **Cell 0:** Back, by long blink or dwell, on screens that go deeper. On the overlay it's an ordinary answer.
- **The primary action** (Do it, Send, Home) is always on the bottom row of full-screen decision screens.
- When the overlay is hidden, only **•• Show** is left, in cell 7.

## 3. Colour comes from the mood model, and only from it

- Navigation is **paper** (`--paper #F2EFE8`, `--paper-2 #F8F6F1`) and **ink** (`--ink #141414`). It never takes colour.
- **Feelings** take their family colour (`feelings.js`). Hue is the quadrant of the mood model, and depth is intensity:

  | Colour | Feeling | Energy |
  |---|---|---|
  | red | unpleasant | high |
  | yellow | pleasant | high |
  | blue | unpleasant | low |
  | green | pleasant | low |

- **Answer boards** (the overlay) colour each row by meaning. This uses the model's pleasant ↔ unpleasant axis:

  | Row | Meaning | Mark | Colour (wash / looked at) |
  |---|---|---|---|
  | top | positive | ↑ | `--pos` green `#B2E3C3` / `#3DB46E` |
  | middle | neutral | – | `--neu` sand `#E8DFCB` / `#C9BB9B` |
  | bottom | negative | ↓ | `--neg` red `#F7B0A6` / `#EC5D4F` |

  The mark repeats the meaning, so colour is never the only signal. Ink text on every one of these shades is at least 4.5:1.
- Don't add colours outside these tokens.
- The answer tiles use soft white → colour gradients in **OKLCH** (`--pos-wash`, `--neu-wash`, `--neg-wash`, and
  `-strong` for the looked-at tile). Ink text stays ≥ 7:1 on all of them.

### The look: a macOS utility window

Heavily based on a minimal Mac sidebar (Notion / OpenAI style), in our palette and type.

| Element | Style |
|---|---|
| Overlay background | Frosted blur (`backdrop-filter`), so the page never reads through the gaps |
| Surfaces | Solid paper, never translucent; 1px hairline edge (`--hair`), radius 18px on the 3 × 3 |
| Looked-at target | Colour deepens + 1.5px ink ring + a soft shadow, like a selected sidebar row |
| Long-blink / dwell progress | A 4px ink bar filling along the bottom edge (`.fill`, driven by `--p`) |
| •• command tabs | Flat, soft-grey buttons (`--fill`), radius 10px; white with a hairline when the tile is looked at |
| Icons | Thin 1.6px strokes |
| Context | Lives **inside** the grid: the overlay's centre cell (`.ov-status`) shows mode · bank and the question, or "You said …" for 2.5 s. It is not a target, so it is a safe place to rest the eyes |
| Gaze indicator | None besides the looked-at target: no glow follows the eyes |

## 4. Components

| Component | What it is |
|---|---|
| `Grid n={2\|3}` | One screen = one grid. Everything sits in whole cells. |
| `Cell n cell="…" onSelect command dwell` | A target. `cell` lists cell indexes (`"6 7 8"` spans the bottom row). `command = { label, icon?, run }` adds the •• tab. |
| `Panel n cell` | A non-target: message, summary, progress. It has no outline, so a resting gaze never acts. |
| `Back n onSelect stop?` | Cell 0. Shows **Stop** while the agent works. |
| `Option n cell label detail onSelect command?` | A list choice: 1–3 words, plus one fact from the page. |
| `Primary n cell onSelect icon` | The ink-filled primary action, always on the bottom row. |
| `CommandTab command` | The **••** tab. You rarely use it directly; `command` on a Cell draws it. |
| `useDwellEngine(input, { dwell, rootRef })` | The gesture loop. You rarely need it; surfaces call it for you. |

### Surfaces

| Surface | Use it for |
|---|---|
| `<EyeNavUI grid input agent onEvent headerRight initial />` | The full-screen Ask/Tell flow. The agent contract is in `agent.js`. |
| `<Overlay input banks question onSay startHidden initialBank dwell={false} />` | The 3 × 3 answer board over a website. `ref` gives `select / command / ask / tell / show / hide / toggle`. |

`input` is a ref whose `.current = { mode: "eyes"|"mouse", getPoint(), getQuadrant?(), getBlink?() }`. It's read every
frame, so updating it never causes a re-render.

## 5. Words

- Labels are 1–3 words, in sentence case, with no full stop. A detail is one fact copied from the page.
- Don't put instructions on screen.
- Use UK English and plain words, with no exclamation marks.
- Never put words in the user's mouth. Drafts contain page facts, plus the feeling word the user chose, plus a request that
  matches the chosen topic.

## 6. Type, size and motion

- **Type:** Inclusive Sans, weights 400 and 500.
- **Targets fill whole cells:**
  - 3 × 3 labels are 30–50 px
  - 2 × 2 labels are 40–68 px
  - command tabs are 19 px, in a 44 px tab
- **Gaps:** 24 px on a 2 × 2, 18 px on a 3 × 3, 12 px on the overlay.
- **Motion** is springy and settles with a slight overshoot (`--spring`):
  - screens enter as a diagonal wave
  - a looked-at target lifts
  - a chosen target presses
  - a commanded target's tab pops

  Only state changes move, and all of it switches off under `prefers-reduced-motion`.

## Files

```
src/
  index.js        exports
  eyenav.css      tokens (:root, :host), components, command tab, motion
  overlay.css     the overlay surface (frosted paper)
  shell.css       page-level styles for full-screen apps
  dwell.jsx       Target, CommandTab, useDwellEngine, setSelectSound: the gesture grammar
  doubleBlink.js  short blinks → double blinks
  Grid.jsx        Grid, Cell, Panel, Back, Option, Primary, Icon
  EyeNavUI.jsx    the full-screen Ask/Tell flow
  Overlay.jsx     the answer board over a website
  banks.js        the overlay's answer banks and command cells
  feelings.js     the 12 feeling words and their colours
  agent.js        the agent contract and the mock agent
```
