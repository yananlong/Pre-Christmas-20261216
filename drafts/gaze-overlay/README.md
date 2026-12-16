# Gaze overlay: a 3 × 3 answer board over another application

A semi-opaque board of nine answers that sits on top of the page the assistant is working on. The person
looks at a tile and closes their eyes for a moment to choose it. Double blinks switch between banks of
answers, between asking and telling, and hide the board.

This is a prototype next to `drafts/glance-demo`, not a replacement for it. See "How this differs from Wink Wink, Nudge Nudge" below.

## Run

```bash
cd packages/react-gaze && npm install
cd ../../drafts/gaze-overlay && npm install
npm run dev                                   # http://localhost:5210
```

It opens in mouse mode with a stand-in check-in page behind the board. Press **E** (or use the panel) to start
the camera and calibrate; after calibration it switches to the eyes. Use Chrome or Edge on `localhost`.

## Gestures

Cells are the tracker's 3 × 3 grid: thirds across, and rows of 40% / 30% / 30% down.

| Look at | Do | Result |
|---|---|---|
| Any tile | Long blink (eyes closed 400 ms) | Chooses that answer. It is shown in the top bar and spoken. |
| Middle left | Blink twice | The bank to the left |
| Middle right | Blink twice | The bank to the right |
| Bottom left | Blink twice | Asking: the Answer bank |
| Bottom right | Blink twice | Telling: the telling bank used last |
| Bottom middle | Blink twice | Hides the board. The same again shows it. |

- The three banks are a ring: **Answer** (asking), **Steer** and **Me** (telling). Left and right wrap.
- Each tile that has a double-blink command carries a small tab with two dots and the name of where it leads.
- When the board is hidden, only the **Show** tab is left, in the ninth you look at to bring it back.
- When the assistant asks something, the board shows itself on the Answer bank.
- Top row is green (positive), middle orange (neutral), bottom red (negative). Each row also has its own
  mark (up, level, down), so colour is not the only signal.

**With a mouse:** hover is looking, click is the long blink, double-click is the double blink.

**Operator keys:** **E** start eye tracking · **M** mouse / eyes · **C** calibrate · **H** hide / show ·
**A** assistant asks · **D** status panel.

**Previews without a camera:** `?bank=answer|steer|me`, `?hidden=1`, `?opacity=0.35…0.95`, `?panel=0`.

## Files

```
src/
  AnswerOverlay.jsx  The board. No tracker or backend imports.        ← drop this in
  overlay.css        Its styles, all prefixed ao-
  banks.js           The 27 answers and which cell runs which command
  doubleBlink.js     Turns short blinks into "double blink at cell N"
  App.jsx, demo.css  Demo shell: stand-in page, react-gaze-tracker, mouse fallback, keys, panel
tests/
  doubleBlink.test.mjs   node --test (npm test)
  flow-cdp.mjs           the whole flow in mouse mode through headless Chrome; run steps in its header
```

To use the board elsewhere:

```jsx
const ui = useRef(null);
const doubles = useMemo(() => createDoubleBlink((cell) => ui.current.doubleBlink(cell)), []);
const gaze = useGaze({
  grid: 3,
  onSelect: (cell) => ui.current.select(cell),          // long blink
  onBlink: (cell, ms) => doubles.blink(cell, ms),       // short blinks, counted into double blinks
});

<AnswerOverlay ref={ui} question={assistantQuestion} look={gaze.quadrant} blinkProgress={gaze.blinkProgress}
  onSay={({ bank, mode, cell, label }) => sendToAssistant(label)} />
```

`ui.current.ask()` shows the board on the Answer bank; `show()`, `hide()` and `toggle()` do what they say.

`onBlink` is new in `react-gaze-tracker` (added with this demo). It fires when the eyes reopen after a blink
that was too short to select.

## What has and has not been tested

- **Tested:** the double-blink counter (`npm test`), and every gesture in mouse mode in a headless browser
  (`tests/flow-cdp.mjs`).
- **Not tested:** anything with a camera. Nobody has yet used the board with their eyes, so gaze accuracy on
  nine cells, real double-blink detection and the timing values are all unproven.

## Known limits and open questions

- **Accidental double blinks.** People blink twice in a row without meaning to. Every double-blink command
  can be undone by another double blink, but how often it misfires needs measuring. The window is 700 ms
  (`doubleBlink.js`).
- **Two meanings on five tiles.** The middle-left, middle-right and bottom tiles choose an answer on a long
  blink and run a command on a double blink. Only blink length tells them apart.
- **The wording is draft.** The 27 answers in `banks.js` are placeholders that nobody who would use the board
  has reviewed.
- **No blink-count feedback yet.** The first of two blinks gives no sign that it was counted.
- **The mode follows the bank.** There is one ring of three banks; asking and telling are not separate sets
  of banks.

## How this differs from Wink Wink, Nudge Nudge

`drafts/glance-demo` is full-screen, paper and ink, and reserves colour for feelings
(`docs/DESIGN-SYSTEM.md` §4). This board breaks that rule on purpose: it is an overlay, and it uses green,
orange and red for positive, neutral and negative answers. It also adds double-blink commands, which Wink Wink, Nudge Nudge
does not have. If the two are merged, the colour rule is the first thing to settle.
