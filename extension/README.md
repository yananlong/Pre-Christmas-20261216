# Wink Wink, Nudge Nudge: browse with your eyes (Chrome extension)

A side-panel extension for any Chromium browser (Chrome, Edge, Brave, Arc, Opera). You calibrate webcam eye tracking on the page you're on. Then you pick one of **4 or 9 actions** with a look and a long blink, and a **vision-model agent** carries out the action on the page with trusted clicks, typing, keys, scrolling and drags, much like Playwright. **Mistral Voxtral** narrates onboarding and calibration, which you can mute, and transcribes spoken tasks.

The [root README](../README.md) tells the story and documents the design language and the diagrams. This file is the hands-on reference.

| Page overlay | Calibration | Side panel |
|:--|:--|:--|
| ![The 3x3 grid over a page, with the looked-at tile lifted](docs/screenshots/page-grid.png) | ![The calibration dot gliding along its route](docs/screenshots/calibration.png) | <img src="docs/screenshots/side-panel.png" width="260" alt="The side panel with the suggested actions and a run waiting for Yes or No"> |

## Run it from the repo (updates itself)

For the team. Set it up once, and every change pushed to the branch reaches your Chrome without zip files.

1. Clone the repo, then in `extension/` run `npm install`.
2. **Keys, once.** Copy `src/lib/keys.local.example.js` to `src/lib/keys.local.js` and paste your vision model and Mistral keys. The file is gitignored. The build puts the keys into `dist/` on your computer only, so you never type them into Settings.
3. **Start the updater** and leave it running in a terminal: `npm run live`. It builds now, then checks for new commits every minute. When there are some, it pulls them and rebuilds. Editing your keys file also triggers a rebuild.
4. **In Chrome, once:** open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick `extension/dist`.

After a rebuild, Wink Wink, Nudge Nudge reloads itself the next time its side panel is closed. If the panel is open, a black bar offers **Update now**. It never reloads on its own while you use it, because a reload switches the camera off and loses the calibration. If you have local edits, the updater says so and skips pulling.

`npm run pack` refuses to run while `keys.local.js` exists, so your keys can't end up in the committed release zip. For a private zip with your keys, run `PACK_OUT=release/local npm run pack` (that folder is gitignored).

**Try it without the extension.** `npm run build:sim`, then serve `dist/` (for example `cd dist && python3 -m http.server 5300 --bind 127.0.0.1`; the build holds your keys, so keep it off the network) and open `/sim/` for the full setup and panel, or `/sim/look/` for the tiles. The mouse is your gaze, and Space or Enter is a long blink.

## Install (no build needed)

1. Download [`release/eyenav.zip`](release/eyenav.zip) and unzip it.
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder.
4. Pin Wink Wink, Nudge Nudge and click its icon to open the side panel.

[`release/eyenav.crx`](release/eyenav.crx) is the same build, signed. Chromium browsers block CRX files from outside the Web Store unless a policy allows them, so the zip route above is the reliable one. The CRX is useful for managed installs (`ExtensionInstallAllowlist` / `ExtensionInstallSources`) and as the base of a Web Store upload.

## Using it

The first time you open the panel, onboarding walks you through these steps, with Voxtral reading each one aloud. The speaker button in the header mutes it.

1. **Keys**: paste a vision model key (from your vision model provider's dashboard) and a Mistral key (console.mistral.ai). Both are optional at first and stored only in `chrome.storage.local`.
2. **Camera**: Chrome can't show a camera prompt inside a side panel, so a one-off tab asks for camera and microphone access. A distance meter then helps you sit about an arm's length from the screen.
3. **Calibrate**: a black dot rests in the corners and glides along the edges and diagonals of the web page (about 40 s), followed by four held-out checks. This is the same journey as the `drafts/gaze-demo` app on :5199.
4. **Test**: the grid appears on the page. Look at a tile and it lights up. A ~0.4 s long blink selects it.
5. **Use**: in the panel, set **Eyes** to **Use**. Long-blink a tile to arm it (it's read aloud), then long-blink again to start the agent. An armed tile disarms itself after 8 s.

| Gesture | What it does |
| --- | --- |
| Long blink (~0.4 s) | Arm a tile, run the armed tile, stop a run, or pick an answer |
| Double blink | Show or hide the grid on the page (turns **Use** on when Eyes is off) |
| Triple blink, then speak | Spoken task: Voxtral transcribes it, Wink Wink, Nudge Nudge reads it back and waits for a long-blink Yes / No |

| In the panel | What it does |
| --- | --- |
| **4 / 9** toggle | Switches between a 2×2 and a 3×3 grid, both in the panel and on the page. The vision model is asked again for that many actions. |
| Action tiles | The vision model suggests these from a screenshot and a text summary of the page. Each one is a goal plus a step plan. Click a tile to run it without gaze. |
| ⟳ | Ask the vision model for fresh suggestions. |
| Text box / 🎤 | Type a task, or dictate it (Voxtral transcription) and it runs. |
| Run card | A chat: your task, the plan, the model's questions and your answers, each agent step live, a **Stop** button and the final answer. |
| Settings ⚙ | Keys, agent and suggestion models (35B-A3B v3.1 free tier, 35B-A3B and 27B v4), max steps, voice, and **About me**, the profile used to fill forms and write messages. |

**Follow-up questions.** For open-ended tasks (a hotel, a purchase, a message) the agent first asks a few short clarifying questions with `ask_choice`, such as destination, dates, guests and budget. Each one shows 2–4 options as buttons and as tiles on the page, which you pick with a long blink, and you can also type your own answer. It then does the task in one go with your answers.

**Safety.** Before the agent books, buys, sends a message or submits a form, it must call `ask_user`. That question appears in the panel, and on the page as Yes (left column) or No (right column), which you answer with a long blink. The agent never types passwords or payment details. A long blink at any time during a run stops it.

### Demo sites with curated actions

The vision model writes the suggestions live. These sites also have hand-written presets, which serve as hints for it and as a fallback without a key:

- **booking.com**: scripted flows for **Find a hotel**, **Book a flight** and **Rent a car**. The panel asks each detail itself, one chat bubble at a time with fixed options (or type/say your own), then the agent searches and asks again at the real forks (which hotel, which fare) and stops before payment. Onboarding ends with a Booking.com demo and a "Sign in with Google" helper (you type any password yourself).
- **chess.com**: play the computer, open with e4 (a real drag), daily puzzle…
- **web.whatsapp.com**: reply "On my way", send 👍, answer unread chats (each asks before sending)…
- **encodeclub.com**: fill in the application form from your profile (asks before submitting)…
- **google.\***: plus a generic set for any other site.

## How it works

```
side panel (React)                                     web page
┌──────────────────────────────────────────┐   tabs.sendMessage   ┌────────────────────────────┐
│ useGaze (react-gaze-tracker, WebEyeTrack)│ ───────────────────▶ │ content.js (Shadow DOM)    │
│   camera + BlazeGaze + MediaPipe WASM    │   cal dot, grid,     │  calibration dot, 2×2/3×3  │
│   gaze is in page-viewport fractions     │   gaze, agent cursor │  tile grid, gaze point,    │
│ suggest.js → model (structured output)   │ ◀─────────────────── │  agent cursor + status     │
│ agent.js   → model (function calling)    │   describe / hello   └────────────────────────────┘
│ cdp.js     → chrome.debugger (CDP input) │ ───── trusted mouse/keyboard, screenshots ─────▶
│ voice.js   → Voxtral TTS / STT           │
└──────────────────────────────────────────┘
```

- **The gaze tracker runs in the side panel.** It keeps running while an agent navigates between pages, and camera permission is granted once for the extension rather than per site. Calibration targets are page-viewport fractions, so the fitted map points at the page.
- **Agent loop.** A screenshot goes in, and the model makes one tool call (`tool_choice: "required"`, thinking on) with coordinates as integers in [0, 1000]. Only the last 3 screenshots are kept, and `answer` ends the run. The tools are `click`, `double_click`, `type_text`, `select_option`, `press_key`, `scroll`, `drag`, `navigate`, `go_back`, `wait`, `ask_choice`, `ask_user` and `answer`. When a link opens a new tab, the agent follows it.
- **No remote code (MV3).** The MediaPipe WASM and face model are bundled. `react-gaze-tracker` now reads `globalThis.__REACT_GAZE_ASSETS__` for their URLs and falls back to the CDN as before.
- **Privacy.** Camera frames are processed locally. Page screenshots and your "About me" text go to the vision model provider only while a suggestion or run is in progress. Dictation clips and narration text go to Mistral.

## Develop

```bash
cd extension
npm install
npm run build        # downloads the face model once, builds into dist/ (Load unpacked → dist/)
npm run watch        # rebuild on change, then hit ↻ on the extension card
npm run pack         # build + release/eyenav.zip + release/eyenav.crx (signs with key.pem, created on first run, gitignored)
npm run icons        # regenerate the toolbar icons
```

**End-to-end test** (`tests/e2e.mjs`). It loads `dist/` into Playwright's Chromium with a fake camera, then checks that the gaze model loads under the MV3 CSP, that the vision model suggests 4 and 9 actions, and that the overlay draws. It finishes by running a real vision-model agent that fills in and submits [a sign-up form](tests/fixtures/form.html) from the profile. It reads `VISION_API_KEY` from the repo-root `.env`.

```bash
npm run build && xvfb-run -a npm run test:e2e   # HEADED=1 for a visible browser; CHROMIUM_PATH=… to reuse a cached Chromium
```

Limits: calibration is lost when the side panel closes, because the camera stops with it. Webcam gaze is coarse, which is why there are 4 or 9 big targets rather than pointing. A page can be scrolled or resized after calibration, but if you move your head or the window, recalibrate.
