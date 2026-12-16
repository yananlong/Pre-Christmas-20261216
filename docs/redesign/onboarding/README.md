# Setup redesign: before and after

This folder packages the new setup flow for the side panel. It is the part of the redesign that is about the user flow. The look of the cards on the page is a separate decision. Both will go into one pull request later.

## In short

**Problem.** The old setup asked for two API keys before showing anything. It then took seven steps and about ten clicks. That is a lot for a tool made for people who use their eyes instead of a mouse.

**Approach.** We took Apple's setup screens as the model. Each screen has one idea, one button and plain words. Anything that can wait is moved out of setup. The gesture is taught by doing it.

**Result.** Setup now takes two clicks: "Set up" and "Turn on camera". After that it is hands-free. Positioning and calibration start by themselves. The last step is a real pick with the eyes, and that pick finishes setup.

![Before](flow-before.png)

![After](flow-after.png)

## What was wrong, and the fix

| What happened | Principle | Fix |
|---|---|---|
| Two API keys on screen 2, before anything works. The copy says "chrome.storage.local", the vision model and "Voxtral". | Speak the user's language. Ask for information when it is needed, not up front. | Keys are gone from setup. Wink Wink, Nudge Nudge asks for a key the first time an agent needs one. |
| Back, Skip and a primary button on every screen. Skip looks as important as Continue. | One clear next step. | One full-width button at the bottom. A quiet text link to leave. |
| Raw system state: "Status: tracking", "9/9 · good", and an orange "Not calibrated" chip during setup. | Show status in plain words. Don't warn about something the user hasn't had a chance to do yet. | The title says what to do: "Move a little closer", "Hold still", "Follow the dot". No chip during setup. |
| On a new tab, calibration stops and asks you to pick one of four websites. | Prevent errors instead of reporting them. | Setup opens a calm page by itself. |
| An eye-gaze tool takes about ten clicks to set up. | Accessibility first. Teach by doing. | Two clicks. Everything after the camera is automatic or done with the eyes. |
| The test step asks for a grid size before you know what a grid is. It counts "Selections: 0". A picked tile says "Starting" but nothing starts. | Defaults over choices. Honest feedback. | Practice has one real target, "Finish setup". Picking it finishes setup and the tile says "Done". Test mode now says "Selected". |
| The Booking.com demo needs a key, so most people see a red error. | Don't show an error the user didn't cause. | The demo is no longer part of setup. It stays in the main view. |
| A narration box repeats a long paragraph under the screen text. | Say one thing once. | The voice reads the screen's own words. No second box. |
| Skipping calibration still ends on "You're ready", but nothing works. | Never claim success you don't have. | No skip in the middle. "Set up later" ends setup honestly. |
| Gestures are explained once in a paragraph and must be remembered. | Recognition over recall. | You do the gesture once in practice. The last screen lists three gestures, one line each. |
| The distance meter on the page covers the bottom-left choice the whole time. | Don't cover content with status nobody needs right now. | The meter only shows up when you need to move. |

## Step by step

### Before

| | |
|---|---|
| ![](before/01-welcome.png) Welcome. Long copy plus a narration box saying the same thing. | ![](before/02-api-keys.png) Two API keys, first thing. |
| ![](before/04-camera-on.png) Camera. "Status: tracking" and a technical meter. | ![](before/05-calibrate-needs-a-page.png) Calibration can't start on a new tab. |
| ![](before/07-calibrating.png) Calibrating. | ![](before/08-calibrated.png) Result as "9/9 · good". |
| ![](before/10-test-selected.png) Test. Grid size choice, a counter, and "Starting" on a test pick. | ![](before/11-booking-demo.png) Booking.com demo with a red error. |
| ![](before/12-ready.png) "You're ready", even when calibration was skipped. | ![](before/13-main-view.png) Main view. The distance meter covers a choice. |

### After

| | |
|---|---|
| ![](after/01-hello.png) **Hello.** One button. "Not now" as a text link. | ![](after/02-camera.png) **Camera.** The privacy promise sits where the camera is asked for. |
| ![](after/04-too-far.png) **Position.** The oval grows or shrinks with your distance, like Face ID. | ![](after/05-hold-still.png) **In range.** The ring closes and calibration starts by itself. |
| ![](after/06-calibrating.png) **Calibrate.** Only a progress ring and "Follow the dot". | ![](after/07-calibrated.png) **Calibrated.** It moves on by itself. |
| ![](after/08-retry-if-poor.png) **Retry.** Only shown when calibration went badly. | ![](after/09-practice.png) **Practice.** One real target on the page. Empty tiles get a gentle nudge. |
| ![](after/10-practice-eyes-closing.png) **Eyes closing.** Only the screen darkens. The tile doesn't fill, because your eyes are shut. | ![](after/11-practice-picked.png) **Picked.** Flash, tile says "Done", setup is saved. |
| ![](after/12-all-set.png) **All set.** Three gestures. The real actions are already on the page. | ![](after/13-main-view.png) **Main view.** The distance meter is gone while you're in range. |

## Where the ideas came from

- **Face ID setup.** A frame that shows your position, and a ring that closes when you're ready. No Continue button.
- **iPhone Setup Assistant.** Big centred title, one or two sentences, a primary button pinned to the bottom, "Set up later" as a text link.
- **Apple's onboarding guidance.** Defer what can wait, teach by doing, keep it short.
- **Vercel.** Black primary button, hairline rules, no decoration.

## Try it without installing the extension

The simulator runs the real side panel and the real page overlay side by side in one browser tab. The mouse over the page is where you look. Holding Space closes your eyes. A bar at the top sets your face distance and how calibration turns out.

```
cd extension
npm run build:sim
cd dist && python3 -m http.server 5300 --bind 127.0.0.1
```

Then open http://localhost:5300/sim/. "Start over" resets setup. All screenshots in this folder come from the simulator, with a stand-in for the camera.

## Files

Flow only:

- `extension/src/panel/Onboarding.jsx`: rewritten.
- `extension/src/panel/App.jsx`: practice grid on the page, calibration progress, calibration returns its result, setup stays open until "Done", test picks say "Selected".
- `extension/src/panel/glass.css`: the "Setup" section at the end.
- `extension/sim/`, `extension/vite.sim.config.js` and the `build:sim` script in `extension/package.json`: the simulator.

Shared with the cards redesign (the new React overlay):

- `extension/src/overlay/bridge.js`: a pick can carry its own word, a new grid re-arms the eyes-closed light, the picked state is shorter.
- `extension/src/overlay/components/Tile.jsx`, `GazeGrid.jsx`, `Overlay.jsx`: the pick word and blank tiles.
- `extension/src/overlay/components/Feedback.jsx`: the distance meter shows only when needed.
- `extension/src/overlay/overlay.css` and `extension/src/lib/voice.js`: the faster pick animation and sound.

The new setup leans on the new overlay for the practice step. So it ships together with the cards redesign, not on its own.

## Still open

- The main view after setup is still crowded: Off, Test and Use, a 4 or 9 switch, refresh, typing and the mic. It needs the same pass.
- The recorded welcome line says "I'll talk you through it". Without a Mistral key the later screens are silent.
- Not yet tried in real Chrome with a real camera. The camera permission tab is the part to check first.
- Setup opens the Wikipedia article on eye tracking when the tab can't be used. We may want our own page instead.
