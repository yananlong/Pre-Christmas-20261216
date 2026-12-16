// Automated end-to-end flow test for the Wink Wink, Nudge Nudge eye-gaze demo (mouse mode), driven over the
// Chrome DevTools Protocol. Pointer positions are computed from the DOM (centre of
// [data-target][data-cell~="N"]), never hard-coded. Checks dwell timing, the refractory /
// re-arm rules after a selection, the ask → confirm → run → done flow, Stop, the
// tell → review → tone → shade → send flow, the 3 × 3 grid, and jitter tolerance.
//
// How to run (needs Chrome):
//   cd drafts/glance-demo
//   npx vite build
//   (npx vite preview --port 5201 --strictPort &)
//   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new \
//     --remote-debugging-port=9333 --user-data-dir=$TMPDIR/glance-chrome \
//     --window-size=1440,900 about:blank &
//   node tests/flow-cdp.mjs 9333
//
// argv[2] = CDP port (default 9333), argv[3] = app base URL (default http://localhost:5201).
// Prints PASS/FAIL per check and exits 1 if any check fails.

const port = process.argv[2] ?? "9333";
const base = process.argv[3] ?? "http://localhost:5201";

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
const text = async () => String(await ev("document.querySelector('main').innerText")).replace(/\s+/g, " ");
const move = (x, y) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
const cellCenter = (cell) => ev(`(() => { const el = document.querySelector('[data-target][data-cell~="${cell}"]'); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; })()`);
const goto = async (q) => { await send("Page.navigate", { url: `${base}/?${q}` }); await sleep(1000); await move(720, 40); await sleep(150); };
const until = async (pred, timeoutMs, step = 100) => { const t0 = Date.now(); for (;;) { if (await pred()) return Date.now() - t0; if (Date.now() - t0 >= timeoutMs) return null; await sleep(step); } };
// Move onto a target's centre and wait until pred() holds (screen change). Generous timeout:
// after a selection the engine waits 600 ms and needs a ≥150 px move before dwell restarts.
const dwellUntil = async (cell, pred, timeoutMs = 4000) => { const c = await cellCenter(cell); if (!c) return { c, dt: null }; await move(c.x, c.y); return { c, dt: await until(pred, timeoutMs) }; };

let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${String(detail).slice(0, 90)}`); };

// ---- 1–3: home dwell, refractory, re-arm ---------------------------------------------------
await goto("screen=home");
for (let x = 60; x <= 1380; x += 60) { await move(x, 450); await sleep(15); } // quick sweep across both halves
await move(720, 40); await sleep(1500);                                        // park on the header, wait past any dwell
let t = await text();
check("1. quick sweep across both home halves does not select", t.includes("Ask") && t.includes("Tell") && !t.includes("Track order"), t);

const askC = await cellCenter("0");                                            // Ask spans cells "0 2" (left half)
await move(askC.x, askC.y);
const rest0 = Date.now();
await sleep(900);
t = await text();
check("2a. resting on Ask for 0.9 s does not select", t.includes("Ask") && !t.includes("Track order"), t);
const askDt = await until(async () => (await text()).includes("Track order"), 2500);
check("2b. by ~1.6 s the ask screen shows \"Track order\"", askDt !== null && askDt <= 2000, `appeared after ${askDt} ms (rest ${Date.now() - rest0} ms): ${await text()}`);

await sleep(3000);                                                             // pointer still parked where Ask was
t = await text();
check("3. resting pointer after a selection triggers nothing (still on ask after 3 s)", t.includes("Track order") && !t.includes("Agent will"), t);

// ---- 4: ask → confirm → run → done → home ---------------------------------------------------
let d = await dwellUntil("1", async () => (await text()).includes("Agent will"));   // "Track order"
t = await text();
check("4a. ask → Track order → confirm shows \"Agent will\"", d.dt !== null && t.includes("Track order"), `after ${d.dt} ms: ${t}`);
d = await dwellUntil("2", async () => (await text()).includes("Agent is"));          // "Do it"
check("4b. Do it → run screen", d.dt !== null, `after ${d.dt} ms: ${await text()}`);
const doneDt = await until(async () => { const s = await text(); return s.includes("Done") && s.includes("Home"); }, 5000);
check("4c. \"Done\" appears within 5 s", doneDt !== null, `after ${doneDt} ms: ${await text()}`);
await move(720, 40); await sleep(300);                                         // move ≥150 px so the engine re-arms
d = await dwellUntil("2", async () => (await text()).includes("Say something"));   // "Home" on done
t = await text();
check("4d. Home returns to Ask/Tell", d.dt !== null && t.includes("Ask") && t.includes("Tell"), `after ${d.dt} ms: ${t}`);

// ---- 5: Stop on the run screen ---------------------------------------------------------------
await goto("screen=run");
const stopC = await cellCenter("0");                                           // "Stop"
await move(stopC.x, stopC.y);
const stopDt = await until(async () => (await text()).includes("Agent will"), 1500);
check("5. Stop on ?screen=run returns to confirm within 1.5 s", stopDt !== null, `after ${stopDt} ms: ${await text()}`);

// ---- 6: tell → review (no feeling) ------------------------------------------------------------
await goto("screen=tell");
await sleep(700);                                                              // list loads after ~450 ms
d = await dwellUntil("1", async () => (await text()).includes("My order KH-48213")); // "Late delivery"
t = await text();
check("6. tell → Late delivery → review shows KH-48213, no \"I feel\"", d.dt !== null && !t.includes("I feel"), `after ${d.dt} ms: ${t}`);

// ---- 7: add feeling → tone → red → shade → Frustrated -----------------------------------------
d = await dwellUntil("2", async () => (await text()).includes("Excited"));      // "Add feeling" → tone map
check("7a. Add feeling → tone map", d.dt !== null, `after ${d.dt} ms: ${await text()}`);
d = await dwellUntil("0", async () => (await text()).includes("Back"), 4500);   // red quadrant (dwell 1.5 s)
t = await text();
check("7b. red quadrant → shade screen", d.dt !== null && t.includes("Frustrated") && t.includes("Stressed"), `after ${d.dt} ms: ${t}`);
d = await dwellUntil("3", async () => (await text()).includes("I feel frustrated"), 4500); // "Frustrated"
t = await text();
check("7c. Frustrated → review message contains \"I feel frustrated\"", d.dt !== null, `after ${d.dt} ms: ${t}`);

// ---- 8: Send → Sent ---------------------------------------------------------------------------
await move(720, 40); await sleep(300);                                         // re-arm
d = await dwellUntil("3", async () => (await text()).includes("Agent is"));      // "Send" → run
const sentDt = await until(async () => (await text()).includes("Sent"), 5000);
check("8. Send → \"Sent\" within 5 s", d.dt !== null && sentDt !== null, `send after ${d.dt} ms, Sent after ${sentDt} ms: ${await text()}`);

// ---- 9: 3 × 3 grid ----------------------------------------------------------------------------
await goto("screen=ask&grid=3");
await sleep(1500);                                                             // wait for the list to load
const cells9 = await ev("document.querySelectorAll('[data-grid=\"3\"] > *').length");
check("9a. ?grid=3 ask screen has 9 cells once loaded", cells9 === 9, `count=${cells9}`);
const c4 = await cellCenter("4");                                              // centre cell
let centreDt = null;
if (c4) { await move(c4.x, c4.y); centreDt = await until(async () => (await text()).includes("Agent will"), 3000); }
check("9b. dwelling the centre cell (4) selects it → confirm", c4 != null && centreDt !== null, `after ${centreDt} ms: ${await text()}`);

// ---- 10: jitter tolerated ---------------------------------------------------------------------
await goto("screen=tell");
await sleep(700);
const c1 = await cellCenter("1"), c2 = await cellCenter("2");
await move(c1.x, c1.y);
const j0 = Date.now();
await sleep(700);
await move(c2.x, c2.y); await sleep(120); await move(c1.x, c1.y);              // brief exit (< 250 ms) and back
const revDt = await until(async () => (await text()).includes("My order KH-48213"), Math.max(50, 2200 - (Date.now() - j0)));
check("10. 120 ms jitter does not reset dwell; review by ~2.2 s", revDt !== null, `after ${Date.now() - j0} ms: ${await text()}`);

ws.close();
console.log(fails ? `\n${fails} check(s) FAILED` : "\nall checks passed");
process.exit(fails ? 1 : 0);
