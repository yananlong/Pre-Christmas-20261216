# Wink Wink, Nudge Nudge design system

These are the rules every screen follows. If something new doesn't fit them, change the rules here first.

## 1. One screen = one grid
- Every screen is a single `<Grid n>` from `src/Grid.jsx`, and everything sits in **whole cells**.
  Nothing is placed in between cells, and there's no scrolling.
- **List screens** (choosing from what the agent suggests) use the grid size under test, 2 × 2 or 3 × 3.
  **Decision screens** (home, confirm, review, feeling, done) are always 2 × 2.
- Cells are numbered in reading order: on a 2 × 2 they are 0–3, on a 3 × 3 they are 0–8. A target can span
  several cells (`cell="2 3"` is the bottom row of a 2 × 2) as long as they form a rectangle.

## 2. Fixed places
| Place | Always |
|---|---|
| Cell 0 (top-left) | **Back**, or **Stop** while the agent works. Exceptions: home and the feeling map. |
| Bottom row, ending bottom-right | **The primary action** (Do it, Send, Home). Ink fill. One per screen. |
| Header | Brand, then a breadcrumb of where you are, then status on the right. Never a target. |

## 3. Targets and non-targets
- **Targets** are `Cell`, `Option`, `Back` and `Primary`. They're paper with a thin ink outline. When gaze
  is on one, it gets a thick outline and a fill bar along the bottom. When chosen, it gets a heavy inset flash.
- **Panels** are non-targets: messages, summaries, progress. They have **no outline**, so a resting gaze
  never selects anything, and the outline difference tells people what is selectable.
- Empty cells are left blank, never filled with a decoy.

## 4. Colour means feeling and nothing else
- Navigation is paper (`#F2EFE8`) and ink (`#141414`).
- **Hue = quadrant of the mood model**:
  - red: unpleasant, high energy
  - yellow: pleasant, high energy
  - blue: unpleasant, low energy
  - green: pleasant, low energy
- **Depth = intensity.** The deepest shade is the strongest word.
- The 12 words and their exact colours live in `src/content.js`. Don't add new colours. Every text/background
  pair is at least 4.5:1, and most are 7:1 or better.
- The only colour outside the feeling screens is the chosen feeling itself (the highlight in the message and
  the "Add feeling" button once it's set), plus the four-square swatch that signals "feeling" on that button.

## 5. Words
- **Labels are 1–3 words**, sentence case, with no full stop: "Track order", "Add feeling".
- A **detail** is optional: one fact copied from the page, such as "KH-48213" or "Table lamp".
- No instructions on screen. The layout should make the next step obvious. "Reading the page…" is the only
  status text a user sees.
- UK English, plain words, no exclamation marks.
- Never put words in the user's mouth. Drafts contain page facts, plus the user's chosen feeling word verbatim,
  plus a request that matches the chosen topic.

## 6. Type and size
- **Font:** Inclusive Sans, weights 400 and 500.
- **On a 2 × 2:**
  - option labels 40–68 px
  - Back 44 px
  - primary 40–60 px
  - message 24–38 px
- **On a 3 × 3:** option labels 30–48 px, Back 34 px.
- **Spacing:** gap 24 px on a 2 × 2 and 18 px on a 3 × 3. Radius 28 / 22 px.

## 7. Motion
- Only state changes move: the gaze light, the fill bar, the step spinner and the speaking wave.
- Everything respects `prefers-reduced-motion`.
