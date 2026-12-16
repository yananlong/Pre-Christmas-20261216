// Automated check for the Wink Wink, Nudge Nudge extension in headless Chrome, over the Chrome DevTools Protocol.
// No puppeteer: raw CDP over WebSocket (Node >= 22 has a global WebSocket).
//
//   1. serve tests/page.html:        python3 -m http.server 8931 --directory tests
//   2. launch Chrome:
//      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
//        --headless=new --remote-debugging-port=9333 --user-data-dir=$(mktemp -d) \
//        --window-size=1440,900 --load-extension=<abs dist> --disable-extensions-except=<abs dist> about:blank
//   3. node tests/cdp-check.mjs 9333 http://127.0.0.1:8931/page.html <abs dist> <output.png>
//
// Checks: content script mounts in a shadow root, board starts hidden with only the •• Show tab,
// double-clicking Show reveals the 3x3 board, hover sets data-look on the right tile (shadow-DOM
// hit-testing), clicking a tile says it ("You said …" in the bar) and sends eyenav:say to the
// background worker (read from its console). Saves a screenshot of the board.

const port = process.argv[2] ?? "9333";
const pageUrl = process.argv[3] ?? "http://127.0.0.1:8931/page.html";
const screenshotOut = process.argv[4] ?? new URL("../docs/screenshot.png", import.meta.url).pathname;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();

const connect = async (target) => {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.addEventListener("open", r); ws.addEventListener("error", j); });
  let id = 0; const pending = new Map(); const events = [];
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method) events.push(m);
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  return { ws, send, events };
};

const page = targets.find((t) => t.type === "page");
if (!page) { console.log("FAIL  no page target"); process.exit(1); }
const c = await connect(page);
const ev = async (expression) => (await c.send("Runtime.evaluate", { expression, returnByValue: true })).result?.result?.value;
const mouse = (type, x, y, clickCount = 0) => c.send("Input.dispatchMouseEvent", { type, x, y, button: clickCount ? "left" : "none", clickCount });
const move = (x, y) => mouse("mouseMoved", x, y);
const clickAt = async (x, y, count = 1) => {
  await move(x, y);
  for (let n = 1; n <= count; n++) { await mouse("mousePressed", x, y, n); await mouse("mouseReleased", x, y, n); }
};
const centre = (sel) => ev(`(() => { const r = document.querySelector('#eyenav-extension-host')?.shadowRoot; if (!r) return null;
  const el = r.querySelector('${sel}'); if (!el) return null; const b = el.getBoundingClientRect();
  return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; })()`);

// Listen to every extension service worker so we can see the background's console.log of eyenav:say.
// (Several built-in component extensions also register a background.js; attach to all of them.)
const swConsoles = [];
for (const t of targets.filter((t) => t.type === "service_worker" && String(t.url).startsWith("chrome-extension://"))) {
  try { const c = await connect(t); await c.send("Runtime.enable"); swConsoles.push(c); } catch { /* suspended */ }
}
const saidMessages = () => swConsoles.flatMap((c) =>
  c.events.filter((m) => m.method === "Runtime.consoleAPICalled")
    .flatMap((m) => m.params.args.map((a) => a.value ?? a.description ?? ""))
    .filter((v) => typeof v === "string" && v.includes("eyenav:say")));

let fails = 0;
const check = (name, ok, detail) => { if (!ok) fails++; console.log(`${ok ? "PASS" : "FAIL"}  ${name} — ${JSON.stringify(detail)?.slice(0, 160)}`); };

await c.send("Page.enable");
await c.send("Runtime.enable");
await c.send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await c.send("Page.navigate", { url: pageUrl });
await sleep(2000); // content script runs at document_idle

// 1. mounted in a shadow root, starts hidden, only the Show tab
const mount = await ev(`(() => { const h = document.querySelector('#eyenav-extension-host'); if (!h || !h.shadowRoot) return null;
  const r = h.shadowRoot; return { hidden: !!r.querySelector('.eyenav-overlay.is-hidden'),
    showTab: r.querySelector('.ov-show .cmd')?.innerText.trim() ?? null,
    tiles: r.querySelectorAll('.ov-tile').length, font: !!document.getElementById('eyenav-font') }; })()`);
check("1. content script mounts in a shadow root, board hidden, only •• Show tab", mount && mount.hidden && mount.showTab === "Show" && mount.tiles === 0 && mount.font, mount);

// 2. double-click the Show tab (bottom-middle) → board appears
const show = await centre(".ov-show .cmd");
await clickAt(show.x, show.y, 2);
await sleep(800);
const board = await ev(`(() => { const r = document.querySelector('#eyenav-extension-host')?.shadowRoot; if (!r) return null;
  return { hidden: !!r.querySelector('.eyenav-overlay.is-hidden'), tiles: r.querySelectorAll('.ov-tile').length,
    first: r.querySelector('.ov-tile[data-cell="0"] .ov-label')?.innerText.trim() ?? null,
    bar: r.querySelector('.ov-said')?.innerText.trim() ?? null }; })()`);
check("2. double-clicking •• Show reveals the 3x3 board (Answer bank)", board && !board.hidden && board.tiles === 9 && board.first === "Yes", board);

// 3. hover each tile → data-look lands on exactly that tile (elementFromPoint inside the shadow root)
const looks = [];
for (let cell = 0; cell < 9; cell++) {
  const p = await centre(`.ov-tile[data-cell="${cell}"]`);
  await move(p.x, p.y); await sleep(70);
  looks.push(await ev(`document.querySelector('#eyenav-extension-host').shadowRoot.querySelector('[data-look]')?.dataset.cell ?? null`));
}
check("3. hover highlights exactly the tile under the pointer, in the shadow root", looks.join(" ") === "0 1 2 3 4 5 6 7 8", looks);

// 4. click tile 0 ("Yes") → long blink → choose: bar shows "You said Yes" and background gets eyenav:say
const p0 = await centre('.ov-tile[data-cell="0"]');
await clickAt(p0.x, p0.y, 1);
await sleep(700);
const said = await ev(`document.querySelector('#eyenav-extension-host').shadowRoot.querySelector('.ov-said')?.innerText.trim() ?? null`);
check("4. clicking tile 0 chooses it: the bar shows what was said", said === "You said Yes", said);
const msgs = saidMessages();
check("4b. background service worker received eyenav:say with bank/mode/label/url",
  msgs.some((m) => m.includes('"type":"eyenav:say"') && m.includes('"bank":"answer"') && m.includes('"label":"Yes"') && m.includes(pageUrl)),
  msgs);

// 5. Alt+G (manifest "commands") toggles the board via the background worker
const hidden = () => ev(`!!document.querySelector('#eyenav-extension-host')?.shadowRoot?.querySelector('.eyenav-overlay.is-hidden')`);
const altG = async () => {
  await c.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "g", code: "KeyG", windowsVirtualKeyCode: 71, nativeVirtualKeyCode: 71, modifiers: 1 });
  await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: "g", code: "KeyG", windowsVirtualKeyCode: 71, nativeVirtualKeyCode: 71, modifiers: 1 });
  await sleep(800);
};
await altG();
check("5. Alt+G hides the board (background -> commands -> eyenav:toggle)", await hidden() === true, await hidden());
await altG();
check("6. Alt+G again shows it back", await hidden() === false, await hidden());

// 6. screenshot of the board over the page
await move(p0.x, p0.y); await sleep(150);
const shot = await c.send("Page.captureScreenshot", { format: "png" });
const { writeFileSync } = await import("node:fs");
writeFileSync(screenshotOut, Buffer.from(shot.result.data, "base64"));
console.log(`screenshot saved to ${screenshotOut}`);

console.log(fails === 0 ? "ALL CHECKS PASSED" : `${fails} CHECK(S) FAILED`);
process.exit(fails === 0 ? 0 : 1);
