// End-to-end flow test for the gaze overlay (<Overlay> from glance-ui) in mouse mode, driven over the
// Chrome DevTools Protocol. The mouse stands in for the eyes: hover = look, click = long blink
// (choose), double-click = double blink (command).
// Pointer positions come from the DOM (centre of [data-cell="N"]), never hard-coded.
// It does NOT test the camera path: gaze accuracy and real blink detection need a person and a webcam.
//
// DOM under test: .glance-overlay (.is-hidden when hidden), answer tiles .ov-tile[data-cell] around a
// centre cell 4 that is a Panel (.ov-status, not a target), holding .ov-kicker ("Asking"/"Telling" + bank
// name) and .ov-question, or .ov-said ("You said <label>"), which clears after 2.5 s or on bank change.
// •• command tabs are the .cmd spans on command cells (label in aria-label), and the hidden state's
// .ov-show .cmd ("Show").
//
// How to run (needs Chrome or Edge):
//   cd drafts/gaze-overlay
//   npx vite build
//   (npx vite preview --port 5211 --strictPort &)
//   chrome --headless=new --remote-debugging-port=9334 --user-data-dir=<tmp dir> --window-size=1440,810 about:blank &
//   node tests/flow-cdp.mjs 9334
//
// argv[2] = CDP port (default 9334), argv[3] = app base URL (default http://localhost:5211).
// Prints PASS/FAIL per check and exits 1 if any check fails.

const port = process.argv[2] ?? "9334";
const base = process.argv[3] ?? "http://localhost:5211";

const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = list.find((t) => t.type === "page");
if (!page) { console.log(`FAIL  no page target on CDP port ${port}`); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true })).result?.result?.value;

const mouse = (type, x, y, clickCount = 0) => send("Input.dispatchMouseEvent", { type, x, y, button: clickCount ? "left" : "none", clickCount });
const move = (x, y) => mouse("mouseMoved", x, y);
const click = async ({ x, y }, count = 1) => {
  await move(x, y);
  for (let n = 1; n <= count; n++) { await mouse("mousePressed", x, y, n); await mouse("mouseReleased", x, y, n); }
};
const centre = (cell) => ev(`(() => { const el = document.querySelector('.ov-tile[data-cell="${cell}"]'); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; })()`);
const panelCentre = () => ev(`(() => { const el = document.querySelector('.ov-status'); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; })()`);
const showTabCentre = () => ev(`(() => { const el = document.querySelector('.ov-show .cmd'); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; })()`);
const state = () => ev(`(() => { const r = document.querySelector('.glance-overlay'); if (!r) return null; const t = (s) => (s?.innerText ?? '').replace(/\\\\s+/g, ' ').trim();
  const k = document.querySelector('.ov-kicker'); const parts = [...(k?.childNodes ?? [])].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim());
  return { hidden: r.classList.contains('is-hidden'),
    looked: [...r.querySelectorAll('[data-look]')].map((e) => e.dataset.cell).join(','),
    mode: parts[0] ?? '', bank: parts[parts.length - 1] ?? '',
    said: t(document.querySelector('.ov-said')),
    question: t(document.querySelector('.ov-question')),
    tabs: [...r.querySelectorAll('.cmd')].map((e) => (e.getAttribute('aria-label') ?? '').replace('Double blink: ', '')).join(' | '),
    first: t(document.querySelector('.ov-tile[data-cell="0"] .ov-label')) }; })()`);
const goto = async (q = "") => { await send("Page.navigate", { url: `${base}/?panel=0${q}` }); await sleep(2200); };
const dbl = async (cell) => { await click(await centre(cell), 2); await sleep(700); return state(); };
const dblAt = async (pt) => { await click(pt, 2); await sleep(700); return state(); };

let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${JSON.stringify(detail).slice(0, 150)}`); };

await send("Page.enable");
await goto();

// ---- start state, looking ---------------------------------------------------------------------
let s = await state();
check("1. starts on the Answer bank, asking, visible, question in the centre", !s.hidden && s.mode === "Asking" && s.bank === "Answer" && s.first === "Yes" && s.question.endsWith("?"), s);
check("2. five command tabs: prev/next bank names, then Ask / Hide / Tell", s.tabs === "Me | Steer | Ask | Hide | Tell", s.tabs);

const cells = []; for (let c = 0; c < 9; c++) cells.push(await centre(c));
const lookedAt = [];
for (const c of [0, 1, 2, 3, 5, 6, 7, 8]) { await move(cells[c].x, cells[c].y); await sleep(80); lookedAt.push((await state()).looked); }
check("3. hovering each of the eight tiles sets data-look on exactly that tile (hover = look)", lookedAt.join(" ") === "0 1 2 3 5 6 7 8", lookedAt);

// ---- the centre cell is not a target --------------------------------------------------------------
const centreIsTarget = await ev(`(() => { const r = document.querySelector('.glance-overlay'); return { tile: !!r.querySelector('.ov-tile[data-cell="4"]'), target: !!r.querySelector('[data-target][data-cell~="4"]') }; })()`);
const pc = await panelCentre();
await move(pc.x, pc.y); await sleep(3000); s = await state();
check("4. cell 4 is the context panel, not a target: resting 3 s on it sets no data-look and says nothing", !centreIsTarget.tile && !centreIsTarget.target && s.looked === "" && !s.said.includes("You said"), { centreIsTarget, looked: s.looked, said: s.said });

// ---- double-click: banks -------------------------------------------------------------------------
s = await dbl(5);
check("5. middle-right ×2 → next bank (Steer, telling); no tile was chosen", s.bank === "Steer" && s.mode === "Telling" && !s.said.includes("You said"), s);
s = await dbl(5);
check("6. middle-right ×2 again → Me", s.bank === "Me" && s.mode === "Telling", s);
s = await dbl(5);
check("7. middle-right ×2 again → wraps to Answer (asking)", s.bank === "Answer" && s.mode === "Asking", s);
s = await dbl(3);
check("8. middle-left ×2 → previous bank, wrapping left to Me", s.bank === "Me" && s.mode === "Telling", s);

// ---- double-click: asking / telling ---------------------------------------------------------------
s = await dbl(6);
check("9. bottom-left ×2 → Answer bank (Asking)", s.bank === "Answer" && s.mode === "Asking", s);
s = await dbl(8);
check("10. bottom-right ×2 → the last telling bank (Me)", s.bank === "Me" && s.mode === "Telling", s);

// ---- click = choose -----------------------------------------------------------------------------
await dbl(6);
await click(cells[1]); await sleep(400); s = await state();
check("11. a click chooses: the centre shows You said <label>", s.said.includes("You said") && s.said.includes("Yes, do it"), s.said);

// ---- a command cell still chooses on a single click ------------------------------------------------
await click(cells[6]); await sleep(400); s = await state();
check("12. a single click on bottom-left still chooses its tile (No)", s.said.includes("You said") && s.said.includes("No") && s.bank === "Answer", s.said);

// ---- the centre returns to the question about 3 s after an answer ---------------------------------
await sleep(2600); s = await state();
check("13. about 3 s after an answer the centre is back on the question", !s.said.includes("You said") && s.question.endsWith("?"), { said: s.said, question: s.question });

// ---- changing the bank clears the answer at once ------------------------------------------------------
await click(cells[1]); await sleep(400); s = await state();
check("14. a fresh answer shows in the centre again", s.said.includes("You said") && s.said.includes("Yes, do it"), s.said);
s = await dbl(5);
check("15. changing the bank clears \"You said\" at once, back to the question", s.bank === "Steer" && !s.said.includes("You said") && s.question !== "", { bank: s.bank, said: s.said, question: s.question });
await dbl(3); // back to the Answer bank

// ---- hide / show -----------------------------------------------------------------------------------
s = await dbl(7);
check("16. bottom-middle ×2 hides the overlay; only the Show tab is left", s.hidden && s.tabs.includes("Show"), s);
s = await dblAt(cells[5]); // where the next-bank tile used to be
check("17. while hidden, bank commands do nothing", s.hidden, s);
await click(cells[1]); await sleep(900); s = await state();
check("18. hidden tiles cannot be chosen", s.hidden && s.said === "", s.said);
let showTab = await showTabCentre();
await click(showTab, 2); await sleep(700); s = await state();
check("19. double-clicking the Show tab brings the board back (once, not toggled twice), centre back on the question", !s.hidden && s.bank === "Answer" && s.mode === "Asking" && !s.said.includes("You said") && s.question.endsWith("?"), s);
s = await dbl(7);
check("20. bottom-middle ×2 hides again", s.hidden, s);
showTab = await showTabCentre();
await click(showTab, 2); await sleep(700); s = await state();
check("21. Show tab again → back where it was (Answer, asking)", !s.hidden && s.bank === "Answer" && s.mode === "Asking", s);

// ---- operator keys -----------------------------------------------------------------------------------
const key = async (k) => { for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: k, text: type === "keyDown" ? k : undefined }); await sleep(700); return state(); };
s = await key("h");
check("22. key H hides for the operator", s.hidden, s);
s = await key("h");
check("23. key H shows again", !s.hidden && s.bank === "Answer", s);
s = await key("a");
check("24. key A (assistant asks) → Answer bank (Asking)", s.bank === "Answer" && s.mode === "Asking", s);

// ---- deep link ---------------------------------------------------------------------------------------
await goto("&bank=me&hidden=1"); s = await state();
check("25. ?bank=me&hidden=1 opens hidden", s.hidden, s);
showTab = await showTabCentre();
await click(showTab, 2); await sleep(700); s = await state();
check("26. …on the Me bank (shown via the Show tab)", !s.hidden && s.bank === "Me" && s.mode === "Telling", s);

console.log(fails ? `\n${fails} check(s) FAILED` : "\nAll checks passed");
ws.close();
process.exit(fails ? 1 : 0);
