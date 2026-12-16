<div align="center">

<img src="extension/public/icons/glance.svg" width="96" alt="Wink Wink, Nudge Nudge logo: a paper squircle with a thin ink eye">

# Wink Wink, Nudge Nudge

**Wink Wink, Nudge Nudge lets people use the web with only their eyes and no hands or voice needed.**

A Chrome extension · webcam eye tracking · [H Company Holo](https://hcompany.ai) agents · [Mistral Voxtral](https://mistral.ai) voice

Built at the H Company hackathon in London on 28 November 2026, where it placed 3rd overall.

</div>

![Wink Wink, Nudge Nudge over a Wikipedia article. Four large tiles (What can I do?, Search the site, Scroll down, Main button) sit over the blurred page. The side panel on the right lists the same four actions.](docs/redesign/onboarding/after/13-main-view.png)

<sub>The four-tile view with the side panel, rendered by the simulator in `extension/sim` with a stand-in for the camera.</sub>

**Launch film (47 s):** [watch it here](docs/video/glance-launch-16x9.mp4). It shows Wink Wink, Nudge Nudge booking a train ticket with only the eyes. It's made in Remotion from the real Wink Wink, Nudge Nudge board, in [`video/`](video/).

---

## Wink Wink, Nudge Nudge in one minute

| | |
|---|---|
| **What it is** | A Chrome extension. A side panel runs webcam eye tracking. A page overlay shows 4 or 9 big tiles over whatever site you are on. |
| **Who it is for** | People who cannot use a mouse, keyboard or voice but still control their eyes and blinking. See [Why we built it](#why-we-built-it). |
| **How you use it** | Look at a tile. Close your eyes for a moment (a long blink) to pick it, and again to start it. You never have to point at a small link. |
| **What does the work** | An [H Company Holo](https://hcompany.ai) agent reads the page, suggests what you can do there, and then does it with real clicks and typing. It asks short questions when it needs details and always asks before it books, buys or sends. |
| **Voice** | [Mistral Voxtral](https://mistral.ai) reads each step aloud, and turns a spoken task into text. |
| **Privacy** | Eye tracking runs on the laptop. No camera video leaves it. |
| **Status** | A working hackathon prototype. See [Limits](#limits) for what it cannot do yet. |

**Try it.** There are three ways, from quickest to most complete:

1. **No install.** Run the [simulator](#try-it-without-the-extension): the real panel and overlay in one browser tab, with the mouse as your gaze.
2. **Load the extension.** [Build it from source](#build-it-run-it-test-it) and use *Load unpacked* in Chrome.
3. **Team builds.** `npm run live` keeps your copy up to date with every push. See [Keep your copy up to date](#keep-your-copy-up-to-date).

## Contents

[Why we built it](#why-we-built-it) · [What Wink Wink, Nudge Nudge does](#what-wink-wink-nudge-nudge-does) · [Tech stack](#tech-stack) · [How it works for the user](#how-it-works-for-the-user) · [Design language](#design-language) · [Under the hood](#under-the-hood) · [Build it, run it, test it](#build-it-run-it-test-it) · [Repository map](#repository-map) · [How the project grew](#how-the-project-grew) · [Credits and team](#credits-and-team) · [Limits](#limits) · [Glossary](#glossary)

---

## Why we built it

**The problem.** Many people live with severe motor and speech impairments but keep voluntary control of their eye movements and blinking. For them the eyes are often the most dependable way to interact with a computer. Most of the web assumes a mouse, a keyboard or a voice. Booking a room or sending a message takes many precise inputs, so these everyday tasks become slow and tiring, or depend on someone else.

**Our approach.** We turn the webcam a laptop already has into an eye tracker that runs inside the browser. Webcam gaze is coarse so we never ask the eyes to point. The page gets four or nine big tiles and a long blink picks one. H Company's Holo reads the page and suggests what you can do there. When you pick a tile Holo does the work with real clicks and typing. It asks short questions when it needs details and it always asks before it books or buys or sends.

**The result.** Wink Wink, Nudge Nudge is a working Chrome extension. You set it up in about a minute and calibrate in about 40 seconds. After that a hotel search in Lisbon is a few looks and blinks. You answer the questions Holo asks about dates and guests and budget, you watch every step, and you say Yes or No before anything final.

**The impact.** Wink Wink, Nudge Nudge gives people with limited hand function and speech independent access to the websites they already use. It runs on a standard laptop webcam, with no specialist eye-tracking hardware.

---

## What Wink Wink, Nudge Nudge does

- **Sets up in two clicks, then by itself.** *Set up* and *Turn on camera* are the only clicks. Positioning, calibration and a practice pick follow hands-free. [Details below.](#setup)
- **Turns gaze into a safe choice.** A look only highlights a tile. Picking takes a deliberate long blink, and starting an action takes a second one. A stray blink can never run anything.
- **Suggests what you can do on the page.** Holo looks at a screenshot and a text summary of the current page and proposes 4 or 9 actions. Sites we have prepared (hotels, flights, shopping, video, maps and more) get better, scripted suggestions. Without a key the panel falls back to hand-written presets.
- **Does the task for you.** The agent clicks, types, scrolls, drags and navigates in your real tab, through the Chrome DevTools Protocol. A ghost cursor and a status pill show each action before it happens.
- **Asks instead of guessing.** For open-ended tasks Holo asks 3 to 5 short questions first, and your answers become tiles you can pick with a blink. Before anything that cannot be undone it asks Yes or No. Yes is the left half of the screen and No is the right half.
- **Lets you speak a task.** Blink three times, say what you want, and Wink Wink, Nudge Nudge reads it back for a Yes or No before it runs.
- **Gives feedback you can sense with your eyes shut.** Holding your eyes shut dims the screen and a sound builds up. The pick lands with one strong white flash and a click. Eyelids let light through, so you know the blink counted. [More on this.](#design-language)
- **Plays simple games.** Tiles for Tetris, Subway Surfers and Temple Run press the keys directly, with no agent in the loop, so a single blink feels instant.
- **Runs without the extension.** A simulator shows the real panel and overlay in a tab. The mouse is the gaze and Space closes the eyes.
- **Updates itself for the team.** `npm run live` pulls new commits and rebuilds, and Chrome reloads the extension when the panel is closed.

---

## Tech stack

Wink Wink, Nudge Nudge is one Chrome extension. The webcam tells us where you look, the grid turns that into a choice, Holo carries the choice out and Voxtral gives it a voice.

```text
webcam ──► MediaPipe + WebEyeTrack ──► gaze grid + long blink ──► Holo agent ──► clicks and typing in Chrome
               where you look               what you want        how to do it
```

| Part | What it does | Built with |
|---|---|---|
| **Vision** | Finds where you look with the laptop's own webcam. It runs on the laptop, so no video leaves it. | [MediaPipe](https://ai.google.dev/edge/mediapipe) Face Landmarker finds the eyes. [WebEyeTrack](https://github.com/RedForestAI/WebEyeTrack) and its BlazeGaze model turn them into a point on screen, running on TensorFlow.js. |
| **Gaze grid** | Puts 4 or 9 big tiles over the page. Looking at a tile highlights it and a long blink picks it. | A content script written as React components (shipped through Preact to stay small) that draws in a Shadow DOM. The One Euro filter keeps the gaze steady. |
| **Agent** | Reads the page and suggests what you can do there. When you pick a tile it does the work step by step. | [H Company Holo](https://hcompany.ai) (Holo3.1 by default, Holo4 selectable). It clicks and types through the Chrome DevTools Protocol (`chrome.debugger`). |
| **Voice** | Turns a spoken task into text and reads each step aloud. | [Mistral Voxtral](https://mistral.ai) transcription and text to speech. |
| **App** | The side panel and the extension itself. | React 19, Vite 7 and Chrome Manifest V3. Type is Hyperlegible Sans. |

The details, with diagrams, are in [Under the hood](#under-the-hood). Credits and licences are in [Credits and team](#credits-and-team).

---

## How it works for the user

### Gestures

A few gestures cover everything. A screen never reacts to raw gaze alone.

| Gesture | What it does |
|---|---|
| **Look** | Highlights a tile. Looking never acts. |
| **Long blink** (about 0.4 s) | Arms the tile you are looking at. A second long blink on it runs it. When Holo asks a question, one long blink on an answer picks it. Tiles that press game keys fire on the first blink. |
| **Two long blinks within 3 s** | Stops a running agent. One stray blink only shows a reminder. |
| **Double blink** | Shows or hides the tiles so you can read the page. |
| **Triple blink, then speak** | Starts a spoken task. Voxtral transcribes it and Wink Wink, Nudge Nudge reads it back for a Yes or No. |

### Setup

Setup takes two clicks, *Set up* and *Turn on camera*. After that it is hands-free, and the last step is a real pick made with the eyes.

![The seven setup screens: Hello, Camera, Position, Calibrate, Retry only if poor, Practice with eyes, All set](docs/redesign/onboarding/flow-after.png)

| | |
|:--|:--|
| <img src="docs/redesign/onboarding/after/06-calibrating.png" alt="Calibration: the page is dimmed, a black dot sits on the page and the side panel says Follow the dot above a progress ring"><br>**Calibrate.** The page dims and a black dot holds in the corners and glides along the edges and diagonals for about 40 s. Four quick checks then score the fit. | <img src="docs/redesign/onboarding/after/10-practice-eyes-closing.png" alt="Practice: the page is dark while the eyes are closed and the Finish setup tile does not fill"><br>**Eyes closing.** While you hold the blink only the screen dims. The tile does not fill, because your eyes are shut. |
| <img src="docs/redesign/onboarding/after/11-practice-picked.png" alt="Practice: the Finish setup tile is filled green after the pick"><br>**Picked.** The screen flashes once and setup is saved. The tile you looked at is jade green. | <img src="docs/redesign/onboarding/after/13-main-view.png" alt="The main view: four tiles over the page and the side panel with Eyes set to Use"><br>**Use it.** Four or nine tiles sit over the page. The side panel lists the same actions with keycap numbers. |

The old setup asked for two API keys before showing anything and took about ten clicks. The new one is the result of a review against Face ID and the iPhone Setup Assistant. Keys are asked for the first time an agent needs one. The before-and-after, with every screen, is in [`docs/redesign/onboarding`](docs/redesign/onboarding/README.md).

### An agent run

<details>
<summary><b>The run, step by step</b> (screenshots from an earlier look of the tiles)</summary>
<br>

These were taken with an earlier look of the tiles (white cards with corner marks), so they look different from the screenshots above. The order of events is the same, with two changes since: Yes and No are now two big halves rather than columns of small tiles, and stopping a run takes two long blinks.

| | |
|:--|:--|
| <img src="docs/readme/glance-hero.jpg" alt="Nine tiles over a hotel search page and the side panel listing the same nine actions suggested by Holo"><br>**Nine tiles.** Holo suggests nine actions for a hotel search page. The panel lists the same nine. | <img src="docs/readme/flow-3-arm.jpg" alt="The top-left tile is armed with a progress ring"><br>**Arm.** A long blink arms *Book a stay* and Wink Wink, Nudge Nudge reads it aloud. A second long blink runs it. |
| <img src="docs/readme/flow-4-ask.jpg" alt="Four answer tiles for the question: what budget per night"><br>**Answer.** Holo asks for missing details with `ask_choice`. The answers become tiles and one long blink picks one. | <img src="docs/readme/flow-5-run.jpg" alt="The agent cursor with a dark label points at See availability; a status pill at the top shows the current step"><br>**Watch it run.** The tiles step aside. A ghost cursor and a status pill show each action before it happens. |
| <img src="docs/readme/flow-6-confirm.jpg" alt="Yes tiles on the left and No tiles on the right"><br>**Confirm.** Before checkout Holo must ask with `ask_user`. Yes is the left side and No is the right side. | <img src="docs/readme/flow-7-done.jpg" alt="The page with a status pill: ready at checkout, stopped before payment"><br>**Done.** Holo reports back in one line. It stops before payment and never types passwords or card details. |
| <img src="docs/readme/flow-voice.jpg" alt="A listening pill with sound bars showing the transcribed task"><br>**Or say it.** A triple blink opens the microphone. Voxtral writes down the task and Wink Wink, Nudge Nudge asks Yes or No before it runs. | <img src="docs/readme/panel-run.png" width="300" alt="The run card shows answered questions as chat bubbles, completed steps with green ticks and a Yes or No question"><br>**The run as a chat.** Your answers are bubbles. Each agent step is a quiet line with a tick. |

</details>

### The side panel

The panel is where you set things up and where a run is logged. Everything in it can also be done with the eyes on the page.

| Control | What it does |
|---|---|
| **Eyes: Off · Test · Use** | *Off* hides the tiles. *Test* shows them and says *Selected* without running anything. *Use* makes picks run actions. |
| **4 / 9** | Switches between a 2×2 and a 3×3 grid on the page and in the panel. Holo is asked again for that many actions. |
| **Action tiles** | Holo's suggestions for the page in front of you. Each tile is a goal plus a step plan. Click one to run it without gaze. |
| **⟳** | Ask Holo for fresh suggestions. |
| **Text box and microphone** | Type a task or dictate it. |
| **Run card** | A chat: your task, the plan, Holo's questions and your answers, each agent step live, a **Stop** button and the final answer. |
| **Settings** | Keys, the agent and suggestion models, the step limit (default 40), the voice, the language, and **About me**, a profile the agent can use to fill forms. |

### Sites with prepared actions

Holo writes the suggestions live for any page. These sites also have hand-written presets, which act as hints for Holo and as the fallback when there is no key.

| Sites | What is prepared |
|---|---|
| **booking.com** | Scripted flows for **Find a hotel**, **Book a flight** and **Rent a car**. The panel asks each detail itself with fixed options, builds a precise task from the answers and stops before payment. |
| **Shopping** (Amazon, eBay, Argos, John Lewis, Etsy, ASOS, IKEA and others) | Find a product, add it to the basket, go to checkout (it stops before paying), compare delivery options, sort by price or rating, and open order history. |
| **YouTube · Reddit · Google Maps** | Scripted flows to find a video, find a thread or get directions. |
| **chess.com · web.whatsapp.com · encodeclub.com** | Play the computer or open with e4 (a real drag), reply to chats (each asks before sending), fill in an application form from your profile. |
| **Tetris · Subway Surfers · Temple Run** | Tiles that press the game's keys directly. |
| **Anything else** | A generic set, plus whatever Holo suggests from the page. |

---

## Design language

A calm, near-monochrome utility style, set by Apple's setup screens and Vercel's black-and-hairline look. The type is Hyperlegible Sans, bundled with the extension, because its letter shapes keep I and l from looking alike. Figures are tabular, which draws a plain 0: the font's slashed zero flickered like a glitch when tiles moved.

The [launch film](docs/video/glance-launch-16x9.mp4) and the extension share one design: the same flash, the same settle after a pick and the same sounds.

The overlay sits on someone else's website and has to work on top of any page. Each tile is set like a small poster: a small caption over a very large title, with the words pushed to the outer edge of the screen so that two titles are never close together. The text stays black in every state, so contrast never drops.

| Token | Value | Used for |
|---|---|---|
| Ink and text | `#000000`, `#171717`, `#646464` | Titles, buttons, secondary text |
| Surface | `#FFFFFF`, `#FAFAFA` | Tiles and cards. A hairline and a soft shadow separate them from the page. |
| Look | `#29A383` (jade) | The whole tile you are looking at. 3.2:1 against the white tiles (WCAG 1.4.11 needs 3:1) and 6.7:1 with black text. |
| Armed | `#FBDCEF` (pink) | The tile after a full blink |
| Fill ramp | lime `#E2F0BD` to pink `#F6CEE7` | The progress fill that rises through a tile while a hold runs. Skipped while your eyes are shut. |
| OK · danger | `#1F9D55` · `#DA2F35` | Success and error states |
| Shape | 10 px tile radius, 8 px gap, 20 px inset | The grid |
| Motion | `cubic-bezier(.2, .8, .2, 1)` | Every transition. No bounce, except one small press when a pick lands (the tile dips to 97% and springs back over 0.42 s). Respects `prefers-reduced-motion`. |
| Flash | `#FFFFFF`, 0.7 s | Full white at once, held for a quarter of a second, then a softer fade. Only when a pick is made with the eyes shut. |
| Sound | Build-up, then confirm | While the eyes stay shut, ticks speed up and climb over a rising swell. The confirm is a click with a low thump and a short two-note ring. Made live in Web Audio ([`pickSound.ts`](packages/react-gaze/src/pickSound.ts)). |

The state colours come from Radix Colors v3. All tokens live in [`extension/src/overlay/tokens.css`](extension/src/overlay/tokens.css), and the components only use those names.

### Decisions and why

| Decision | Why |
|---|---|
| Big tiles, 4 or 9 per screen | Webcam gaze is coarse, so we pick between regions and never point at small controls. |
| A long blink picks, not dwell | People blink all the time, so dwell or a normal blink would misfire. A held 0.4 s blink is deliberate. |
| Arm first, then confirm with a second long blink | One stray blink can never run an action. An armed tile disarms itself after 8 s. |
| Stopping needs two long blinks within 3 s | A stray blink must not kill a run, but Stop still has to be reachable with the eyes alone. |
| Yes is the left half and No the right half | Left versus right is the most robust split a webcam tracker can make. A yes or no question is always two big halves, whatever grid is on screen. |
| Holo asks before it books, buys or sends | The person stays in charge of anything that cannot be undone. Passwords and payment details are never typed. |
| Feedback you can see with your eyes shut | Eyelids let a little light through, mostly red. Colour is lost but a change of brightness across the screen still comes through. The screen goes dark when the hold starts, brightens with the timer and gives one strong white flash when the choice is made, held long enough to come through the lids. One flash per pick, never a strobe, and white rather than saturated red. |
| Feedback you can hear with your eyes shut | A sound builds up while the eyes stay shut and peaks as the pick lands, then a click confirms it. It only starts once the eyes have been shut longer than a normal blink, so ordinary blinking stays silent. |
| The picked tile settles after the flash | A small press and spring-back shows which tile was picked. Under the white it would be missed, so it waits until the flash lifts. Subtle on purpose: felt more than seen. |
| The page is blurred and washed out behind the grid | The tiles stand alone, over any website. |
| Setup is two clicks, then hands-free | An eye-gaze tool should not need ten clicks. Keys wait until an agent needs one. |
| The distance meter only appears when you need to move | It used to cover a tile the whole time. |
| Every agent step is shown | A ghost cursor, a status pill and a chat log keep the user in control and able to stop. |
| The tracker runs in the side panel | It survives page navigations and the camera permission is granted once for the extension. |

---

## Under the hood

### Architecture

```mermaid
flowchart LR
  subgraph panel["Side panel · React 19 + Vite"]
    cam["Webcam"] --> gaze["react-gaze-tracker<br/>WebEyeTrack · BlazeGaze<br/>MediaPipe WASM"]
    gaze --> app["App.jsx<br/>gesture grammar"]
    app --> sug["suggest.js"]
    app --> agt["agent.js"]
    agt --> cdp["cdp.js"]
    app --> voice["voice.js"]
  end
  subgraph tab["Web page"]
    overlay["content.js<br/>Shadow DOM overlay"]
    site["The website"]
  end
  app -- "grid · gaze · cal · agent status" --> overlay
  overlay -- "page summary" --> app
  cdp -- "chrome.debugger<br/>trusted input + screenshots" --> site
  sug -- "screenshot + page text" --> holo[("H Company Holo")]
  agt -- "function calling" --> holo
  voice -- "speech and dictation" --> vox[("Mistral Voxtral")]
```

- **Side panel** (`extension/src/panel`). Runs the camera, the tracker, the gesture logic and every API call. Gaze is mapped to page-viewport fractions so it lines up with the page and not the panel.
- **content.js** (`extension/src/overlay`). The overlay, built as React components and shipped as one self-running script. It draws inside a closed Shadow DOM with `pointer-events: none`. The page never restyles the overlay and the agent's clicks pass through it. When the panel closes the overlay clears itself.
- **cdp.js**. A small Playwright-style driver over `chrome.debugger`. CDP input events are trusted so they work on React apps and drag and drop.
- **Service worker** (`extension/public/background.js`). Opens the panel from the toolbar button and, for live builds, checks for a newer build.

### One agent run

```mermaid
sequenceDiagram
  actor U as User
  participant P as Side panel
  participant O as Page overlay
  participant H as Holo
  participant T as Tab via CDP
  U->>P: second long blink on the armed tile
  P->>T: attach chrome.debugger
  loop until answer, Stop or the step limit (40)
    P->>O: hide overlay for the screenshot
    P->>T: Page.captureScreenshot
    P->>H: task + history + last 3 screenshots + tools
    H-->>P: exactly one tool call
    alt ask_choice
      P->>O: 2 to 4 answers as tiles
      U->>P: long blink on an answer
    else ask_user
      P->>O: Yes half and No half
      U->>P: long blink Yes or No
    else click, type_text, scroll, drag, key, navigate
      P->>O: ghost cursor and label
      P->>T: trusted Input events
    else answer
      P->>O: done status
    end
  end
  P->>T: detach
```

### Gesture grammar

```mermaid
stateDiagram-v2
  [*] --> Looking
  Looking --> Armed: long blink on a tile
  Armed --> Armed: long blink on another tile
  Armed --> Looking: 8 s without a blink
  Armed --> Running: long blink on the same tile
  Running --> Asking: Holo calls ask_choice or ask_user
  Asking --> Running: long blink on an answer
  Running --> Looking: two long blinks within 3 s stop it, or Holo answers
  Looking --> Hidden: double blink
  Hidden --> Looking: double blink
  Looking --> Listening: triple blink
  Listening --> ReadBack: Voxtral transcript
  ReadBack --> Running: Yes on the left
  ReadBack --> Looking: No on the right
```

### Calibration pipeline

```mermaid
flowchart TB
  subgraph cap["1 · Capture, about 40 s with narration"]
    direction LR
    a["Face check<br/>steady for 0.8 s"] --> b["Journey<br/>centre and 4 corners held<br/>8 lines traced"] --> c["Clean<br/>held dots keep the most consistent 70%<br/>moving dot labelled 180 ms late"]
  end
  subgraph fit["2 · Fit and measure"]
    direction LR
    d["Fit<br/>WebEyeTrack affine map<br/>runs behind the first check"] --> e["4 held-out checks<br/>quadrant centres"] --> f["Score<br/>good 4 of 4 · ok 3 of 4"] --> g["Track<br/>One Euro filter + dead-zone<br/>cell hysteresis"]
  end
  cap --> fit
```

<details>
<summary><b>Timings and thresholds</b></summary>
<br>

| What | Value | Where |
|---|---|---|
| Long blink | 400 ms, eyes closed with the face in view | `react-gaze/src/index.tsx` |
| Cell used for a blink | Where you looked about 250 ms before the lids started to close | `index.tsx` |
| Armed tile timeout | 8 s | `extension/src/panel/App.jsx` |
| Stop a run | Two long blinks within 3 s | `App.jsx` |
| Double blink | Two quick blinks and no third within 750 ms | `App.jsx` |
| Triple blink | Each blink 50 to 350 ms, gaps under 650 ms, all within 1.8 s, then 1.5 s cooldown | `react-gaze/src/blinks.ts` |
| Cell hysteresis | 5% of the screen around the current cell | `calibration.ts` |
| 3 × 3 rows | Top row 40% tall, because gaze estimates sag and looking up is harder | `calibration.ts` |
| Smoothing | One Euro filter plus a 22 px fixation dead-zone scaled to the page width | `filter.ts`, `App.jsx` |
| Calibration holds | 700 ms settle and 900 ms capture per held dot. Checks are 450 + 450 ms. | `index.tsx` |
| Distance tuner | Green within ±15% of the distance you calibrated at | `index.tsx`, `overlay/components/Feedback.jsx` |
| Agent | Up to 40 steps by default (3 to 60 in Settings), last 3 screenshots kept, rate limits retried with back-off | `agent.js`, `hcompany.js`, `storage.js` |

</details>

<details>
<summary><b>Agent tools</b> (function calling, coordinates as integers in 0 to 1000)</summary>
<br>

Follows H Company's [agent-loop guide](https://hub.hcompany.ai/agent-loop) with `tool_choice: "required"` and thinking on.

| Tool | What it does |
|---|---|
| `click` · `double_click` | Trusted mouse events at a point |
| `type_text` | Click a field and insert text, optionally clear it first and press Enter |
| `select_option` | Choose an option in a native `<select>` without opening it |
| `press_key` | Keys and combinations such as `Enter` or `Control+a` |
| `scroll` · `drag` | Wheel events, and press-move-release for sliders or chess moves |
| `navigate` · `go_back` · `wait` | Page navigation and pauses |
| `ask_choice` | A question with 2 to 4 answers. They become tiles and chat chips. Typing works too. |
| `ask_user` | A Yes or No question. The system prompt requires it before booking, buying, sending, submitting or deleting. |
| `answer` | Ends the run with one or two sentences for the user |

Holo also follows a few rules from the system prompt. It asks 3 to 5 short questions on open-ended tasks. It offers a choice between the top results instead of picking for you. It closes cookie banners. It never enters passwords, card details or one-time codes. When a link opens a new tab the agent follows it.

</details>

<details>
<summary><b>How suggestions are made</b></summary>
<br>

1. Wait for the tab to finish loading.
2. `content.js` sends a short summary of what is visible: title, headings, buttons, form fields and viewport text.
3. The panel takes a screenshot with the overlay hidden.
4. Holo returns exactly 4 or 9 actions as structured JSON. Each has a title, a detail, an on-screen anchor, a task, a step plan and optional questions.
5. Tiles whose anchor is not on the page are dropped and replaced with honest generic tiles.

Hand-written presets for a few demo sites act as hints for Holo and as a fallback without a key. `tests/suggest-pages.mjs` runs the same prompt against live pages.

Some actions run scripted flows from `src/lib/flows.js` (hotel, flight and car on booking.com, plus shop, YouTube, Reddit and Maps). The panel asks each detail itself with fixed options, builds a precise task and plan from the answers, and Holo still asks at the real forks such as which hotel or which fare.

</details>

<details>
<summary><b>Privacy and keys</b></summary>
<br>

| Data | Where it goes |
|---|---|
| Camera frames | Nowhere. Eye tracking runs locally in the side panel. |
| Page screenshots and page text | H Company, only while suggesting actions or running a task |
| Your "About me" profile | H Company, only during a run, to fill forms |
| Spoken audio and narration text | Mistral Voxtral |
| API keys | `chrome.storage.local` in your browser profile, never synced and never in shipped code |

- MV3 forbids remote code, so the MediaPipe WASM, the face model and the BlazeGaze weights are bundled with the extension.
- The test scripts read keys from a git-ignored `.env`. The CRX signing key `key.pem` and the local keys file `extension/src/lib/keys.local.js` are git-ignored too.

</details>

<details>
<summary><b>Overlay message protocol</b> (panel to page)</summary>
<br>

| Message | Draws |
|---|---|
| `cal:begin` · `cal:show` · `cal:caption` · `cal:end` | Dimmed page, calibration dot and route, caption |
| `grid` | 2 × 2 or 3 × 3 tiles in `actions`, `test`, `choose` or `confirm` mode |
| `gaze` · `select` | Looked-at tile, blink progress, armed or picked state, and the eyes-closed light |
| `agent:cursor` · `agent:status` | Ghost cursor with label, status pill and page edge while running |
| `tuner` · `blinks` · `voice` | Distance gauge, triple-blink dots, listening pill |
| `hide` · `describe` · `ping` | Hide for screenshots, page summary, health check |

</details>

---

## Build it, run it, test it

All commands run from `extension/` unless noted. You need Node 20.19 or later (Vite 7's minimum) and a Chromium browser from Chrome 116.

### Build from source

```bash
cd extension
npm install
npm run build     # fetches the face model once, then builds dist/ (Load unpacked → dist/)
npm run watch     # rebuild on change, then hit ↻ on the extension card
npm run pack      # build + release/glance.zip and a signed release/glance.crx
```

Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, pick `extension/dist`, pin Wink Wink, Nudge Nudge and click its icon to open the side panel.

You need an H Company key for suggestions and agents and a Mistral key for voice. Paste them in **Settings**, or for local builds copy `src/lib/keys.local.example.js` to `src/lib/keys.local.js` (git-ignored) and the build puts them in `dist/`. `npm run pack` refuses to run while that file exists, so keys cannot end up in a release zip.

### Install the packaged build

Unzip [`extension/release/glance.zip`](extension/release/glance.zip) and use **Load unpacked** on the unzipped folder. [`glance.crx`](extension/release/glance.crx) is the same build, signed, for managed installs.

> **Note.** The checked-in zip and CRX were built before the newer setup flow and tile look. To get the current look, build from source or use the simulator.

### Try it without the extension

The simulator runs the real side panel and the real page overlay side by side in one browser tab. The mouse over the page is where you look. Holding Space closes your eyes. A bar at the top sets your face distance and how calibration turns out.

```bash
cd extension
npm run build:sim
cd dist && python3 -m http.server 5300 --bind 127.0.0.1
```

Then open `http://localhost:5300/sim/` for the full setup and panel, or `/sim/look/` for the tiles alone (arrow keys move your eyes and Enter closes them). `build:sim` uses `mkdir -p` and `cp`, so on Windows run it from Git Bash or WSL. If you built with keys, the build holds them, so keep the server off the network.

### Keep your copy up to date

For the team. Set it up once and every change pushed to the branch reaches your Chrome without zip files.

```bash
cd extension
npm install
cp src/lib/keys.local.example.js src/lib/keys.local.js   # paste your keys once
npm run live                                              # builds now, then checks for new commits every minute
```

Load `extension/dist` in Chrome once. After a rebuild Wink Wink, Nudge Nudge reloads itself the next time its side panel is closed. If the panel is open, a black bar offers **Update now**, because a reload switches the camera off and loses the calibration. If you have local edits the updater says so and skips pulling.

### Tests

| Test | What it checks | Run |
|---|---|---|
| [`extension/tests/e2e.mjs`](extension/tests/e2e.mjs) | Loads `dist/` in Playwright's Chromium with a fake camera. The gaze model loads under the MV3 CSP, the overlay draws, Holo suggests actions, and a real Holo agent fills in and submits a [sign-up form](extension/tests/fixtures/form.html) after answering Yes. | `npm run build && npm run test:e2e` (needs `HCOMPANY_API_KEY` in `.env`) |
| [`extension/tests/suggest-pages.mjs`](extension/tests/suggest-pages.mjs) | Runs the suggestion prompt on live pages and saves the screenshots | `node tests/suggest-pages.mjs [url …]` |
| [`packages/react-gaze/test`](packages/react-gaze/test) | Unit tests for calibration maths and the triple-blink detector | `cd packages/react-gaze && npm test` |
| [`drafts/gaze-overlay/tests/flow-cdp.mjs`](drafts/gaze-overlay/tests/flow-cdp.mjs) | The earlier answer-board overlay in mouse mode, driven over CDP | See the header of the file |

The extension has its own hands-on reference in [`extension/README.md`](extension/README.md).

---

## Repository map

| Path | What it is |
|---|---|
| [`extension/`](extension/) | **The submission.** The Chrome MV3 extension: side panel, page overlay, agent, voice and the simulator. See [`extension/README.md`](extension/README.md). |
| [`packages/react-gaze/`](packages/react-gaze/) | `react-gaze-tracker`, our React hook around WebEyeTrack with calibration, long blink, triple blink and the distance estimate |
| [`packages/glance-ui/`](packages/glance-ui/) | The design system of the earlier full-screen and overlay prototypes, with a live gallery. The gesture grammar started here. |
| [`docs/redesign/onboarding/`](docs/redesign/onboarding/README.md) | The new setup flow: what was wrong with the old one, the fix, and before and after screenshots of every screen |
| [`drafts/`](drafts/) | Earlier prototypes: the full-screen Ask/Tell app, the answer-board overlay, a calibration demo, two first extension drafts, and small Python scripts for the H Company API, a Voxtral playground and a Zendesk helper |
| [`demo/`](demo/) | GazeShop, the first demo of the day with YOLO, Holo3 and EyeTrax. It needs a Python server. |
| [`design/`](design/) | HTML visual explorations |
| [`video/`](video/) | The launch film, made in Remotion with the real Wink Wink, Nudge Nudge board. Its sounds come from `video/scripts/make-sfx.py`. The parody train site's font and photo are kept local, so rendering needs them added. |
| [`docs/video/`](docs/video/) | The finished launch film |
| [`docs/readme/`](docs/readme/) | Images used in this README |
| [`docs/PLAN.md`](docs/PLAN.md) | The original build plan. It describes a different architecture (a Node server and a mock retailer) and is kept for history. |
| [`IDEAS.md`](IDEAS.md) · [`ARCHITECTURE.md`](ARCHITECTURE.md) | The first-hour notes. They include Zendesk friction tickets, which are not part of the shipped extension. |
| [`stress-test.md`](stress-test.md) | Desk research on the original travel-booking idea, evidence dated 28 November. It finds the broad idea not yet supported by public evidence and suggests a narrow accessibility-research service as the first test. |

## How the project grew

| Stage | Where | What it was |
|---|---|---|
| 1 · Ideas | [`IDEAS.md`](IDEAS.md), [`ARCHITECTURE.md`](ARCHITECTURE.md) | Use eye tracking and computer vision to find friction in booking and checkout, and file Zendesk tickets. |
| 2 · GazeShop | [`demo/`](demo/) | A Python eye tracker (EyeTrax), YOLO to find controls, and Holo3 to rank the next four actions on a mock shop. |
| 3 · Full-screen board | [`drafts/glance-demo`](drafts/glance-demo/), [`packages/glance-ui`](packages/glance-ui/) | Gaze fully in the browser with WebEyeTrack, an Ask and Tell board, several languages, voice and sound. The gesture grammar and the design system came from here. |
| 4 · The extension | [`extension/`](extension/) | The same ideas as a side panel and a page overlay, with Holo agents that act on real sites and Voxtral voice. |
| 5 · New setup and tile look | [`extension/`](extension/), [`docs/redesign/`](docs/redesign/onboarding/README.md) | Setup in two clicks, the overlay rebuilt as React components in Hyperlegible Sans, yes and no as halves, feedback for closed eyes, a simulator and self-updating team builds. |
| 6 · Launch film | [`video/`](video/), [`docs/video/`](docs/video/) | A 47-second film of Wink Wink, Nudge Nudge booking a train on a parody site, built from the real board components. |

<details>
<summary>Earlier prototype: the full-screen Ask/Tell board</summary>
<br>

Before the extension we built a full-screen board for asking and telling, with a mood model for answers. Its design system lives in [`packages/glance-ui`](packages/glance-ui/) and the app in [`drafts/glance-demo`](drafts/glance-demo/).

| | |
|:--|:--|
| ![The home screen: Ask or Tell](docs/readme/home-screen.png) | ![The Ask screen](docs/readme/ask.png) |
| ![The Tell screen](docs/readme/tell.png) | ![The Me bank of the answer board](docs/readme/me-bank.png) |

</details>

---

## Credits and team

| | |
|---|---|
| Agents and suggestions | [H Company](https://hcompany.ai) Holo models (Holo3.1 35B-A3B by default, Holo4 35B-A3B and 27B selectable) through the OpenAI-compatible Models API |
| Voice | [Mistral Voxtral](https://mistral.ai) text to speech (voice `gb_oliver_neutral`) and transcription |
| Eye tracking | [WebEyeTrack](https://github.com/RedForestAI/WebEyeTrack) by Davalos, Zhang, Goodwin and Biswas (MIT), vendored with BlazeGaze. [MediaPipe](https://ai.google.dev/edge/mediapipe) Face Landmarker and TensorFlow.js. |
| Smoothing | The One Euro filter (Casiez et al., CHI 2012) |
| App | React 19, Vite 7, Chrome Manifest V3 (side panel, `chrome.debugger`, Shadow DOM). The page overlay ships through Preact. |
| Type and colour | Hyperlegible Sans (SIL Open Font Licence, in `extension/public/fonts`). State colours from Radix Colors v3. |

**Team:** [Martin He](https://github.com/martin-he543) · [Yanan Long](https://github.com/yananlong) · [Oscar Yarbrough](https://github.com/oscaryarbrough) · [Jakub (Kuba) Jarzebski](https://github.com/qubula)

---

## Limits

- Wink Wink, Nudge Nudge is designed for people with reliable control of eye movement and blinking. We have not yet evaluated it with patients or clinical users.
- People with restricted eye movement, for example vertical movement only, or unreliable blink control would need other selection methods, such as dwell selection or a single switch.
- Webcam gaze is coarse. Wink Wink, Nudge Nudge picks between 4 or 9 regions and cannot point at a single link.
- If you move your head or the window a lot you need to recalibrate. Calibration is lost when the side panel closes because the camera stops with it.
- It works on websites only and not on the rest of the computer. Chrome's own pages and the Web Store cannot be scripted.
- Holo can be slow or wrong on unfamiliar pages. On the free tier rate limits add waits, which the panel shows.
- Screenshots go to H Company and audio goes to Mistral while you use those features.
- The new setup flow has so far been checked in the simulator with a stand-in camera. A pass in real Chrome with a real camera is still to do (see [`docs/redesign/onboarding`](docs/redesign/onboarding/README.md)).
- The main view after setup is still crowded: Off, Test and Use, the 4 or 9 switch, refresh, typing and the microphone.
- It is installed with Load unpacked and is not in the Chrome Web Store yet. The packaged zip is older than the new setup and tile look (see [Install the packaged build](#install-the-packaged-build)).

## Glossary

| Term | Meaning |
|---|---|
| **Tile** | One big choice on the grid. Wink Wink, Nudge Nudge shows 4 (2 × 2) or 9 (3 × 3) over the page. |
| **Long blink** | Eyes closed for about 0.4 s. It is deliberate, so it can be told apart from a natural blink. |
| **Armed** | A tile after one long blink. A second long blink on it starts the action, and it disarms itself after 8 s. |
| **Calibration** | A 40 second routine where you follow a dot, so the tracker learns where your eyes point on this screen. |
| **Holo** | H Company's computer-use model. It reads screenshots and chooses clicks, typing and scrolling. |
| **Voxtral** | Mistral's speech models, used to read steps aloud and to transcribe a spoken task. |
| **CDP** | The Chrome DevTools Protocol. Wink Wink, Nudge Nudge uses it through `chrome.debugger` to send trusted clicks and keys and to take screenshots. |
| **Side panel** | Chrome's panel next to the page. It runs the camera, the tracker and the agent. |
| **Overlay** | The tiles, calibration dot and agent cursor drawn on top of the page by the content script. |

<sub>MIT licensed. See [LICENSE](LICENSE).</sub>
