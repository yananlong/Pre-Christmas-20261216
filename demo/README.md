# GazeShop demo

Eye-controlled shopping for people who can't move or speak. A Chrome extension reads the page,
**YOLO** finds the on-screen controls, the **vision model** predicts the 4 most likely next actions,
and the user picks a big tile by **looking at it** (webcam eye tracking with **EyeTrax**, dwell to select).
The extension then performs the action with a real mouse click (Chrome DevTools protocol, i.e. computer use).

```
webcam ──► server/gaze.py (EyeTrax: MediaPipe iris + calibrated ridge model + Kalman/EMA)
             └─ ws://127.0.0.1:8766 {x,y} ──► background.js ──► content.js (gaze point, snap to nearest tile)

page ──► content.js ──(DOM controls + screenshot)──► server/app.py
                                                      ├─ YOLO (OmniParser v2 UI detector) → boxes
                                                      ├─ fuse boxes with DOM controls
                                                      └─ vision model ranks → top 4 + all options
tiles ◄───────────────────────────────────────────────┘
gaze dwell on a tile ──► background.js ──► Input.dispatchMouseEvent (trusted click) ──► rescan
```

## Run it

```bash
# one-time setup (from repo root)
python3 -m venv demo/.venv
demo/.venv/bin/pip install ultralytics fastapi "uvicorn[standard]" pillow
curl -L -o demo/models/icon_detect.pt \
  https://huggingface.co/microsoft/OmniParser-v2.0/resolve/main/icon_detect/model.pt
python3.11 -m venv demo/.venv-gaze                     # EyeTrax needs its own env (dependency clash with YOLO)
demo/.venv-gaze/bin/pip install eyetrax websockets

# every time
demo/start.sh               # server + eye tracker. First run shows the 9-dot calibration.
demo/start.sh --calibrate   # redo calibration (new lighting, seat position, glasses on/off)
```

1. In Chrome, go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and pick `demo/extension/`.
   If it was already loaded, click the extension's **reload ⟳** icon.
2. Run `demo/start.sh` in a terminal. macOS will ask for camera access for that terminal app the first time.
   Calibration: sit how you'll sit for the demo, keep your head still, and follow the dots with your eyes.
3. Open **http://127.0.0.1:8765/mock/** (reliable demo shop) or an Amazon product page.
   The panel's pill should read **👁 eye tracker**. Look at a tile for 1.5 s to select it.
   With no tracker running, it falls back to **🖱 mouse** (point at a tile).

## Eye tracking tips

- Webcam gaze is accurate to roughly 100–200 px, so the panel uses 4 big tiles (about 230×250 px), snaps gaze
  to the nearest tile, and keeps a 350 ms grace period so a flicker doesn't reset the dwell.
- **The cyan circle** is where the tracker thinks you're looking. If it sits consistently off to one side,
  recalibrate (`--calibrate`).
- Keep the browser zoom at 100%, and keep Chrome on the same screen you calibrated on (the primary display).
- Even, front-facing light helps a lot. Avoid a bright window behind you.
- Looking at **All options** again flips to the next 4 options. Dropdowns (size, quantity) open as option tiles.

Chrome shows a "GazeShop started debugging this browser" bar. That's the computer-use click channel.

## What to show judges

- **Show YOLO boxes** (footer) draws what the vision model sees, with confidence scores.
- Tiles tagged `👁 DOM+YOLO` were confirmed by vision. `👁 YOLO` means vision-only (no HTML behind it).
- **Best guesses** shows the top 4 predicted actions. **All options** lists everything else.
  Dropdowns (size, quantity) turn into option tiles, since a native dropdown can't be driven by gaze.
- Full flow on the mock shop: Choose size → UK 9 → Buy it now → Place your order → ✅.
- Untick **Vision ranking** to see the instant heuristic ranker. The vision model adds about 2–3 s.

## Files

|                             |                                                                                                 |
| --------------------------- | ----------------------------------------------------------------------------------------------- |
| `server/gaze.py`          | EyeTrax webcam eye tracker: calibration, smoothing, WebSocket stream (`--fake` for no camera) |
| `start.sh`                | starts the server and the eye tracker together                                                  |
| `extension/content.js`    | reads the page, panel UI, dwell selection, performing actions                                   |
| `extension/background.js` | screenshots, server calls, trusted clicks via `chrome.debugger`                               |
| `server/app.py`           | YOLO detection, DOM fusion, heuristics, vision-model ranking                                           |
| `mock/`                   | fake shop (product → cart → checkout) for offline demos                                       |
