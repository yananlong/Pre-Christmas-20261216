# Wink Wink, Nudge Nudge extension

The Wink Wink, Nudge Nudge answer board — `<Overlay>` from the `glance-ui` design system (`packages/glance-ui`) — floating over
any website, as a Chrome extension (Manifest V3). The page stays visible behind the frosted tiles.

## Install

```bash
cd drafts/glance-extension
npm install
npm run build          # writes dist/ (content.js, background.js, manifest.json, web/)
```

Then in Chrome: `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select
`drafts/glance-extension/dist`.

> Note for automated testing: branded **Google Chrome ignores `--load-extension`** on the command line
> (and warns that `--disable-extensions-except` is not allowed). Use a Chromium-based build that allows
> unpacked extensions, e.g. Chrome for Testing:
> `npx @puppeteer/browsers install chrome@stable --path /tmp/cft`

## Use

The board starts **hidden** — only a **•• Show** tab sits bottom-middle. Bring it up any of these ways:

- **double-click the •• Show tab** (double blink)
- click the **toolbar icon**
- press **Alt+G** (manifest `commands` → `toggle-glance`)

Gestures (mouse mode is the default; the pointer stands in for the eyes):

| Gesture | Meaning | Mouse |
|---|---|---|
| look | highlight only, never acts | hover |
| long blink = **choose** the tile | speak it, send it to the backend | click |
| double blink = **command** (•• tab: prev/next bank, Ask, Hide/Show, Tell) | run it | double-click |

Clicking a tile speaks its label (`speechSynthesis`) and shows “You said …” in the top bar.

## Message contract (backend hook)

Every chosen tile sends one message from the content script to the extension's background service worker,
which logs it (`[glance:say] …`). This is where a backend plugs in — replace the `console.log` in
`src/background.js` with a `fetch` to your service.

```js
chrome.runtime.sendMessage({
  type: "glance:say",   // always this
  bank: "answer",       // bank id: "answer" | "steer" | "me"  (see packages/glance-ui/src/banks.js)
  mode: "ask",          // bank mode: "ask" | "tell"
  label: "Yes",         // the tile's label, exactly as shown
  url: location.href,   // the page the board was on
});
```

Show/hide toggles travel the other way: the background sends `{ type: "glance:toggle" }` to the tab
(toolbar icon or Alt+G), and the content script calls `ui.current.toggle()`.

## Automated check

`tests/cdp-check.mjs` drives the built extension in headless Chrome over CDP (no puppeteer needed):

```bash
python3 -m http.server 8931 --directory tests &        # content scripts don't run on file://
"/tmp/cft/chrome/mac_arm-158.0.8127.88/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing" \
  --headless=new --remote-debugging-port=9417 --user-data-dir=$(mktemp -d) --window-size=1440,900 \
  --load-extension=$PWD/dist --disable-extensions-except=$PWD/dist about:blank &
node tests/cdp-check.mjs 9417 http://127.0.0.1:8931/page.html docs/screenshot.png
```

It verifies: shadow-DOM mount, starts hidden with only the •• Show tab, double-click Show reveals the 3 × 3
board, hover highlights exactly the tile under the pointer (the engine hit-tests via the board's root
node — `getRootNode().elementFromPoint` in glance-ui — so it works inside the shadow root), clicking a tile shows
“You said …” **and** delivers `glance:say` to the background worker, and Alt+G toggles the board both ways.
It saves a screenshot of the board. Last run: **all checks passed** (see `docs/screenshot.png`).

## Eye tracking (stretch — adapter point, not wired in)

`src/content/eyes.js` documents exactly how to plug in `react-gaze-tracker` (the same wiring as
`drafts/gaze-overlay/src/App.jsx`): `useGaze({ grid: 3, longBlinkMs: 400, modelBaseUrl: chrome.runtime.getURL("web/") })`,
then `input.current = { mode: "eyes", getPoint, getBlink }`, `onSelect → ui.select()`, and
`createDoubleBlink(...) → ui.command()`. The BlazeGaze weights are already copied to `dist/web/` at build time
and exposed via `web_accessible_resources`, so the model URL works from the content script.

What's missing to make it live:

1. **Bundling** — `react-gaze-tracker` pulls in `@tensorflow/tfjs` + `@mediapipe/tasks-vision`; a MV3 content
   script is a single classic script, so the tracker must be built as a separate injected module (dynamic
   import / second content script), not inlined into `content.js`.
2. **Camera permission** is per site and cannot be requested from a content script; it needs the extension
   popup/options page (`chrome.permissions.request({ permissions: ["camera"] })`) or the site's own permission.
3. **Calibration UI** (`GazeCalibration` from react-gaze-tracker) rendered inside the shadow root.

## Known limits

- Dwell is off on the overlay (by design, per the design system): looking never acts, only click/long-blink chooses.
- Mouse mode blocks page interaction while the board is shown (the overlay covers the viewport); hide it with
  Alt+G / the toolbar icon / •• Hide to use the page.
- The toolbar icon cannot be clicked in headless CDP; it shares the `glance:toggle` path verified via Alt+G.
- `speechSynthesis` needs a user gesture on some Chrome versions; in practice the first click enables it.
- Tested with Chrome for Testing 158 (branded Google Chrome ignores `--load-extension`, see Install).
