# Wink Wink, Nudge Nudge: Ask / Tell eye-gaze UI

Wink Wink, Nudge Nudge lets someone with MND use a website with their eyes. The first screen has two choices:

- **Ask**: the agent suggests actions on the page, the user confirms one, and the agent does it with its steps visible.
- **Tell**: the agent suggests what to say from the page facts. The user can **add a feeling** if they want, then sends.

Every screen is a grid of whole cells. Selection works by holding your gaze (dwell) or by a long blink.
List screens are **3 × 3** (the chosen layout); 2 × 2 is kept for comparison. This build uses a mock agent; the real agent backend plugs
in through one interface.

- **[docs/INTEGRATION.md](docs/INTEGRATION.md)**: how to embed the UI in your tracker setup, and the agent contract for the backend. Start here.
- **[docs/DESIGN-SYSTEM.md](docs/DESIGN-SYSTEM.md)**: the layout, colour and wording rules every screen follows.

## Run

```bash
cd packages/react-gaze && npm install
cd ../../drafts/eyenav-demo && npm install
npm run dev                                   # http://localhost:5200
```

Use Chrome and allow camera access. The camera needs `localhost` or HTTPS. Calibrate on the machine you test on.

**Keys:**
- **M** switches between mouse and eyes
- **G** switches between 2 × 2 and 3 × 3
- **C** recalibrates
- **F** goes fullscreen
- **R** returns home
- **D** opens the debug panel, with time-to-select per choice, useful for comparing grids

**Without a camera:**
- `?screen=home|ask|tell|confirm|run|review|feeling|tone|shade|done`
- `?grid=2`
- `?cal=intro|route|result`

**Test:** `tests/flow-cdp.mjs` drives the whole flow in headless Chrome. Run steps are in its header.

## Calibration, language and sound

- Long-blink select is **400 ms**. Every choice plays a short sine note for its cell (C major, top-left = C).
- Sit about **1 m** from the screen; calibration checks for 80–125 cm.
- On the calibration result screen you can finish hands-free: **say "done"** (Voxtral speech-to-text), or **look left or right and blink**. The prompt is read aloud by Voxtral TTS.
- Pick the language on the intro screen: English, Français, Español, Deutsch, Italiano, Português (add more in `src/i18n.js`).
- Voice needs the local key-holding server (`VOXTRAL_API_KEY` in `.env`); without it the browser voice reads the prompt and the other two ways still work:

```bash
node drafts/chrome-extension/server/index.mjs   # port 8787; vite proxies /api to it
```
