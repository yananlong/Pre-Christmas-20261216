# Wink Wink, Nudge Nudge — Build Plan

> Hackathon prototype for legacy provider Agents hackathon. One polished, reliable happy path.
> Owner/designer/reviewer: Claude (Opus). Implementers: Mistral Vibe workers via Orca.
> If anything in this doc is unclear or contradicts the code, **ask the coordinator — do not guess.**

---

## 1. Principles (non-negotiable; every PR is checked against these)

1. **Never put words in the user's mouth.** The emotion word comes from the fixed vocabulary in §6. The word the user locked is the word used, verbatim. No synonyms, no intensifiers ("very furious"), no other vocabulary words.
2. **Facts only from the page or the user's choices.** The composer may shape wording but never invents details (dates, amounts, names, events).
3. **User stays in control.** Gaze never selects by accident (dwell + steadiness). Nothing is sent without review + deliberate confirmation. Submit/pay/send always goes through `request_approval`. A **Stop** target is always visible while the agent runs.
4. **User can always follow the agent.** Live screenshot + large expressive cursor + plain-language narration.
5. **Built for imprecise eyes.** Minimum target size 200×160 px at 1440×900. Mouse fallback everywhere (toggle `M`).

---

## 2. Architecture

```
 ┌──────────────── Stage laptop (webcam) ────────────────┐
 │  apps/glance  (Vite + React + TS, :5173)              │
 │   • WebGazer gaze engine + mouse fallback             │
 │   • Feeling Map, choices, review, approval            │
 │   • Agent view: screenshot + big cursor + narration   │
 │        │  fetch / SSE  (/api/*, proxied by Vite)       │
 │  server/  (Node 20 + Hono + TS, :8787)                │
 │   • holds LEGACY_PROVIDER_API_KEY, ELEVENLABS_API_KEY             │
 │   • H session bridge: create → long-poll /changes →   │
 │     normalise → SSE to UI; posts tool_results         │
 │   • auto-resolves `tell_user`                         │
 │   • /api/compose (LLM + validator + template fallback)│
 │   • /api/tts (ElevenLabs, fallback = browser speech)  │
 │   • AGENT_MODE=mock → scripted replay, no H calls     │
 └───────────────┬────────────────────────────────────────┘
                 │ HTTPS (Bearer)
      Legacy Agents API  example.invalid/api/v2
                 │ Agent drives cloud browser
                 ▼
      apps/retailer  — "Kestrel Home" mock store (static, public on Vercel)
```

Why this shape:
- The H cloud browser can't reach localhost → the retailer **must be public** (Vercel static).
- The legacy key must never reach the browser → all H calls go through `server/`.
- The H API has no SSE; it has long-poll `GET /sessions/{id}/changes?wait_for_seconds=25`. The server owns that loop and re-broadcasts over SSE.
- **Mock mode** lets UI work proceed without H credits and is the **stage fallback** if the network dies.

### Repo layout
```
apps/retailer/      static HTML/CSS/JS, no build step, vercel.json
apps/glance/        Vite + React 18 + TS
server/             Hono + tsx, src/{index,hSession,mockAgent,compose,tts,protocol}.ts
docs/               PLAN.md (this), SPIKE.md (API findings), BRIEF.md
package.json        npm workspaces: ["apps/*", "server"]; script `dev` runs server+glance
.env                LEGACY_PROVIDER_API_KEY, ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID, RETAILER_URL, AGENT_MODE
```

---

## 3. Legacy Agents API — facts we rely on (from example.invalid docs)

- Base `https://example.invalid`, header `Authorization: Bearer $LEGACY_PROVIDER_API_KEY`. TS SDK `legacy-agent-sdk` exists; **prefer raw fetch** (fewer surprises, easy to log).
- Create: `POST /sessions` `{ agent: {inline agent | "h/web-surfer-flash"}, messages: "...", max_time_s, idle_timeout_s }`. Start URL: inline browser environment `start_url`, or `overrides: {"agent.environments[kind=web].start_url": URL}`.
- Custom tools: `agent.tools: [{name, description, input_schema}]`. Pending calls show up as `pending_tool_calls: [{tool_name, args, id}]` on `/changes` (status `awaiting_tool_results`).
- Reply: `POST /sessions/{id}/tool_results` `{"kind":"tool_result","tool_req":{tool_name,args,id},"result":<json>}` → 202. Echo full `tool_req`.
- Events: `/changes?from_index=N&include_events=true&wait_for_seconds=25` → `new_events`, `first_index`, `status`, `pending_tool_calls`, `answer`. `AgentEvent.data.kind`: `policy_event` (`content`, `reasoning_content`, `tool_reqs`), `observation_event` (`image {type:url|base64}`, `metadata {url,title,viewport_size,cursor_position}`).
- Screenshot URLs need the API key → server proxies them (`GET /api/screenshot?u=`).
- Stop: `DELETE /sessions/{id}` (→ `interrupted`). Pause/resume exist.
- `LiveViewUrlEvent.data.live_view_url` exists — embeddability **unknown** (spike).
- Tool-result wait timeout: **not documented** (spike + ask H engineers).

---

## 4. Agent contract

### Custom tools (exact names/schemas)
| Tool | Args | Result | Who resolves |
|---|---|---|---|
| `tell_user` | `{message: string}` — one short plain-English sentence about what it is doing next | `{ok:true}` | server, immediately (also emits narration) |
| `compose_with_user` | `{field_label: string, topics: string[] (2–4, drawn from page), facts: {order_number?, item?, order_date?, expected_delivery?, actual_delivery?, customer_name?, [k:string]: string}}` | `{status:"approved", text}` or `{status:"cancelled"}` | Wink Wink, Nudge Nudge UI (user) |
| `ask_user_choice` | `{question: string, options: string[] (2–4)}` | `{choice: string}` or `{status:"cancelled"}` | Wink Wink, Nudge Nudge UI (user) |
| `request_approval` | `{action: string, summary: string}` | `{approved: boolean}` | Wink Wink, Nudge Nudge UI (user) |

### Agent instructions (server/src/agentPrompt.ts — coordinator owns wording)
- You act for **Sam Taylor**, who has MND and controls the computer only with their eyes. Profile: name Sam Taylor, email sam.taylor@example.com, order number from the account page.
- Goal: file a complaint about the order on Kestrel Home.
- Dismiss cookie banners/popups/newsletter modals without accepting marketing.
- Before each major phase call `tell_user` once (plain language, ≤ 12 words).
- Fill known details yourself. **Never type free text that did not come from `compose_with_user`.** Type the returned text exactly.
- Before clicking any submit/send/pay button call `request_approval`. If not approved, stop and call `tell_user`.
- If unsure of a choice that belongs to Sam, call `ask_user_choice`.
- Finish with the confirmation/reference number as your answer.

### Server → UI SSE protocol (`GET /api/session/:id/events`)
```ts
type UiEvent =
 | {type:"status", status: "starting"|"running"|"waiting_for_user"|"completed"|"failed"|"stopped"}
 | {type:"narration", text: string, source: "tell_user"|"agent"}
 | {type:"screenshot", src: string /* /api/screenshot?u=… or data: URL */, cursor: [number,number]|null, viewport: [number,number], pageUrl?: string, pageTitle?: string}
 | {type:"action", label: string}           // humanised: "Clicking ‘Contact us’", "Typing your message"
 | {type:"tool_call", id: string, name: "compose_with_user"|"ask_user_choice"|"request_approval", args: object}
 | {type:"done", answer: string|null}
 | {type:"error", message: string}
```
UI → server:
- `POST /api/session` → `{sessionId}` (starts H session or mock)
- `POST /api/session/:id/tool-result` `{toolCallId, result}`
- `POST /api/session/:id/stop`
- `POST /api/compose` `{feeling, topic, length, tone, facts}` → `{text, source:"llm"|"template"}`
- `POST /api/tts` `{text}` → `audio/mpeg` (503 if no key → UI uses `speechSynthesis`)

---

## 5. UX flow (happy path, Sam's demo)

```
0 Welcome/Calibrate ─► 1 Agent working (navigates, dismisses popups, fills order #)
   ─► tool: compose_with_user ─► 2 Feeling Map ─► 3 About ─► 4 How much ─► 5 Tone
   ─► 6 Review (text shown + read aloud) ─► approved text returned to agent
   ─► 7 Agent types text into form (visible) ─► tool: request_approval
   ─► 8 Confirm submit (two-step) ─► 9 Agent submits ─► 10 Done (reference number)
```

### Interaction rules (gaze engine)
- Gaze point is smoothed (exponential moving average, α≈0.25) and shown as a **soft halo ~140px**, not a dot (honest about precision).
- **Dwell to select:** target must contain the smoothed gaze for **1200 ms** (Feeling Map lock: **1500 ms**). A ring fills around the target; leaving the target for >250 ms resets it (grace for jitter).
- After any selection: **600 ms refractory** period, no new dwell starts.
- Every screen after 2 has a **Back** target (top-left). Agent screens have a **Stop** target (top-right, red outline).
- Mouse fallback: hover = gaze, same dwell. `M` toggles mouse/gaze; `C` recalibrates; `D` toggles debug overlay.
- Calibration: 9 dots, each shown 1.6 s; record gaze samples while the user looks (dwell-calibration — Sam cannot click). Show accuracy estimate; "Good enough" → continue.

### Screen specs (1440×900 reference; scale with vw/vh)
**Global frame:** top bar 72px: left = Back (when allowed), centre = step title, right = Stop (agent phases) / mode badge (Gaze ● / Mouse ○). Below the top bar, a full-bleed canvas. Small "agent mini-view" (240×150 screenshot thumbnail + status line) docked bottom-right during user phases, so Sam sees the agent is waiting.

**1 / 7 / 9 — Agent working:** screenshot fills ~70% width, letterboxed on dark. Over it, the **Wink Wink, Nudge Nudge cursor**: 56px ring in accent colour with a soft trail, animating (300 ms ease) between `cursor` positions; on a click action, a ripple pulse. Right column (30%): narration as large text (32px), newest at top, previous lines fading to 40% opacity; humanised action line below it. Status pill: "Working on Kestrel Home…".

**2 — Feeling Map (hero):** full canvas. Continuous colour field (see §6) with a 6×4 grid of words. As gaze moves, the cell under it brightens and its word scales up to 56px; the word is also echoed large at the bottom "You're looking at: **Frustrated**". Dwell 1500 ms on the same cell → it locks: the cell pulses, the word flies to the top bar as a chip, advance to 3. Words in other cells stay 22–26px, 70% opacity. Axis labels in corners, small and quiet: "unpleasant ← → pleasant", "more energy ↑ / ↓ less energy".

**3 — About:** "What is this feeling about?" Options = `topics` from the agent (2–4) as huge cards in a row/grid (min 280×200), each with a one-line fact beneath from `facts` (e.g. "Arrived 25 Nov — expected 18 Nov"). 
**4 — How much:** three cards: "A sentence" / "A few sentences" / "The full story". Each shows a tiny line-count glyph.
**5 — Tone:** three cards: "Polite" / "Firm" / "Blunt". Each shows a one-line example in that tone (static copy).
**6 — Review:** generated text in 36px reading type on a paper-like card, with the feeling word **highlighted** in its map colour (proves verbatim use). Auto-plays TTS; a speaking indicator shows. Targets: **"Use this"** (primary, large), **"Write it again"**, **"Change feeling"** (→ 2). "Use this" returns `{status:"approved", text}`.
**8 — Confirm submit:** shows the latest screenshot of the filled form + agent's `summary`. Big target "Submit it". Dwelling it reveals a second step: "Are you sure? **Yes, submit**" / "Not yet" — deliberate two-step. "Not yet" → `{approved:false}`.
**10 — Done:** big check, "Your complaint was sent." + reference number from agent answer + "Read it to me" target.

---

## 6. Design direction  (source of truth: `design/glance-visual-v2.html`; it supersedes v1 and the notes below)

**v2 rules:**
- No pill shapes.
- Minimal text: no hints, labels or axis captions.
- Webcam gaze error is roughly ±100 px, so the smallest target is 336 × 184 (Back) and option cards are 448 × 564.
- The Feeling Map is **4 × 3 = 12 regions** (348 × 262):
  `Angry Stressed Excited Delighted / Frustrated Worried Hopeful Happy / Disappointed Sad Calm Content`.
- Dwell progress is a bar filling along the bottom of the target. There is no ring over text.
- Review screen: Back, the text, "Again", and "Use this" (2× width, ink filled).

**Mood:** editorial paper and ink (in the spirit of the WeTransfer Ideas Report): hairline rules, pill labels with dotted inner outlines, large tight numerals. **Colour appears in one place only: the feeling** (the Feeling Map field, and the chosen feeling's blurred blob afterwards). Accessibility comes first.

**Type:** `Inclusive Sans` (Google Fonts, variable 300–700), used for everything. Scale (px @1440): 14 / 16 / 18 / 27 / 46 / 76 / 96. Large type tracks tight (-0.03 to -0.05em); captions are uppercase at 14px with +0.07em tracking.

**Tokens:**
```
--paper #F2EFE8  --paper-2 #F8F6F1  --ink #141414  --ink-2 #3F3C38
--rule rgba(20,20,20,.22)  --rule-strong rgba(20,20,20,.55)
feelings (all ≥7:1 with ink): --f-coral #F08A5D  --f-salmon #F2A08F  --f-pink #EDB0D2
  --f-yellow #F5C565  --f-mint #B2DABD  --f-blue #BBD0DC  --f-lilac #C3C6E4
```
- Paper grain overlay (SVG turbulence at 16%, multiply).
- Gaze: a soft white light plus a dotted orbit ring with a black dwell arc. It always renders **under** the text.
- Selected or holding: a 3px ink border. Chosen: a filled ink circle with a tick. Colour is never the only signal.
- Motion is slow; respect `prefers-reduced-motion`.

**Feeling Map colour field:** a blurred mesh of radial blobs. Coral is top-left (unpleasant, high energy); salmon and pink sit top-centre (stress, surprise); yellow is top-right (pleasant, high energy); lilac is bottom-left (unpleasant, low energy); blue is bottom-centre; mint is bottom-right (pleasant, low energy). Hairline grid, words centred-left in ink, and axis pills sitting on the map border.

**Vocabulary** (fixed; columns = valence unpleasant→pleasant, rows = energy high→low). This list is the single source of truth: `shared/feelings.ts` exported to both UI and server validator.
```
row0  Furious       Angry      Stressed   Surprised   Excited    Delighted
row1  Frustrated    Annoyed    Worried    Hopeful     Happy      Proud
row2  Disappointed  Upset      Uneasy     Unsure      Content    Grateful
row3  Hopeless      Sad        Tired      Calm        Relaxed    Relieved
```

---

## 7. Composer (`POST /api/compose`)

Input: `{feeling, topic, length: "sentence"|"few"|"full", tone: "polite"|"firm"|"blunt", facts}`.
1. LLM call (provider TBD by spike: H Models API if it offers chat completions with the same key; else Mistral `mistral-small-latest` with `MISTRAL_API_KEY`). System prompt: first person as the customer; must include the exact word `<feeling>`; must not use any other vocabulary word; only facts provided; no greetings/sign-offs beyond "Thank you."; length targets 1 / 2–3 / 4–6 sentences.
2. **Validator** (deterministic, server-side): (a) feeling word present (case-insensitive, whole word); (b) no other vocabulary word present; (c) every digit sequence / date / proper noun-like token in output appears in `facts` or the input; (d) length within bounds. Fail → one retry with the error appended → fail again → **template fallback** (deterministic sentence templates per length×tone using only facts). Return `source`.
3. "Write it again" calls compose with `variation: n` (temperature up), same validator.

---

## 8. Mock retailer — "Kestrel Home" (`apps/retailer`)

Fictional homeware store. Deliberately cluttered but **deterministic** (same popups, same timing every load). Pretend Sam is logged in.
- `index.html` — loud promo bar, carousel, 3 banners, **cookie banner** (Accept all / Manage — no reject visible until Manage), **newsletter modal** after 1.5 s (small ×, big "Get 10% off" CTA), floating chat bubble that auto-opens a nag after 4 s. Nav: Shop, Rooms, Sale, Inspiration, Account. "Help" only in the footer among 30 links.
- `account.html` — Orders list. Order **KH-48213**: "Sage ceramic table lamp", ordered 14 Nov 2026, expected 18 Nov, delivered 25 Nov, status Delivered. Two other orders as noise.
- `help.html` — FAQ wall (accordion), search that doesn't help, "Still need help? Contact us" link at the bottom.
- `contact.html` — form: Reason (select: Choose… / Late delivery / Damaged item / Late and damaged / Wrong item / Other), Order number, Full name, Email, **"Tell us what happened"** (textarea, 1000 max, counter), "Upload photos" (optional, ignore), checkbox "I confirm the information is accurate" (required), **Submit complaint** button. Also a distracting "Rate your experience" widget.
- `confirmation.html` — "We've received your complaint", reference `KC-` + 6 digits (deterministic from text hash), echoes reason, order number and the submitted text verbatim (proof for the demo). Use `sessionStorage`/query string; no backend.
- Must work at 1280×800 viewport (agent browser), semantic HTML with real `<label>`s and button text (helps the agent).

---

## 9. Work breakdown

| # | Ticket | Owner | Depends |
|---|---|---|---|
| T0 | Root scaffold: workspaces, `.env.example`, `shared/feelings.ts`, tokens.css, this doc | Coordinator | — |
| T1 | Retailer site (§8) + local preview; Vercel deploy after user OK | Mistral | T0 |
| T2 | Server: bridge, SSE protocol, mock agent, tool-result, stop, screenshot proxy, tts, compose+validator+template | Mistral | T0 |
| T3 | Wink Wink, Nudge Nudge core: Vite app, fonts/tokens, gaze engine (WebGazer + EMA + mouse), `useDwell`, `<GazeTarget>`, calibration, debug overlay | Mistral | T0 |
| T4 | H API spike → `docs/SPIKE.md` (tool wait timeout test, live_view embeddability, screenshot fetch, Models API chat) | Mistral | `.env` key |
| T5 | Screens 2–6 + 8 + 10 from §5 | Mistral, Feeling Map polish by Coordinator | T3 |
| T6 | Agent view (screens 1/7/9) + cursor animation + narration + flow state machine wiring to SSE | Mistral | T2, T3 |
| T7 | Integration run vs real H + retailer on Vercel; fix list | Coordinator + checker | all |
| QA | Checker worker per PR: typecheck, lint, build, run mock e2e, screenshots at 1440×900 | Mistral | each |

---

## 10. Risks / open questions
- **Tool-result wait timeout** undocumented — Sam's turn takes 60–120 s. Spike tests 3 min and 8 min waits. Fallback design: agent ends turn with an answer after reaching the form; Wink Wink, Nudge Nudge collects text; we resume via `POST /sessions/{id}/messages` (needs `idle_timeout_s`).
- **Live view embeddability** unknown → default to per-step screenshots (documented).
- Agent may not reliably call `tell_user`; fallback narration = humanised `policy_event.content` / action names.
- WebGazer accuracy on stage lighting — mouse fallback is the stage safety net; demo rehearsal decides.
- Composer provider (H Models vs Mistral) decided by spike.
