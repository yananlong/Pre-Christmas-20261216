// GazeShop content script: reads the page, shows predicted-action tiles,
// selects a tile by gaze dwell (EyeTrax webcam tracker, mouse as fallback),
// then performs the action.
(() => {
  if (window.__gazeshop) { window.__gazeshop.toggle(); return; }
  // A panel left behind by a previous version of the extension (before a reload) is dead: replace it.
  document.querySelectorAll("#gazeshop-host").forEach((n) => n.remove());

  const settings = { dwellMs: 1500, speak: true, showBoxes: false, useLLM: true };
  let state = { tab: "top", page: 0, top: [], all: [], boxes: [], busy: false, selectOpts: null };
  const els = new Map(); // id -> Element
  const PAGE = 4;

  // ---------------------------------------------------------------- UI shell
  const host = document.createElement("div");
  host.id = "gazeshop-host";
  host.style.cssText = "all:initial;position:fixed;inset:0;z-index:2147483646;pointer-events:none;";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
  <style>
    * { box-sizing: border-box; font-family: -apple-system, system-ui, "Segoe UI", sans-serif; }
    #layer { position: fixed; inset: 0; pointer-events: none; }
    .box { position: fixed; border: 2px solid #22d3ee; background: rgba(34,211,238,.08); border-radius: 3px; }
    .box span { position: absolute; top: -16px; left: -2px; font: 10px/14px ui-monospace, monospace; background: #22d3ee; color: #062026; padding: 0 3px; }
    #target { position: fixed; border: 4px solid #facc15; border-radius: 8px; box-shadow: 0 0 0 9999px rgba(0,0,0,.25); transition: all .15s; display: none; }
    #gaze { position: fixed; z-index: 2; border-radius: 50%; display: none; pointer-events: none; transition: width .2s, height .2s, margin .2s; }
    #gaze.mouse { width: 22px; height: 22px; margin: -11px 0 0 -11px; border: 3px solid rgba(250,204,21,.9); background: rgba(250,204,21,.25); }
    #gaze.eye { width: 90px; height: 90px; margin: -45px 0 0 -45px; border: 3px solid rgba(34,211,238,.9); background: radial-gradient(rgba(34,211,238,.35), rgba(34,211,238,.05) 70%); }
    #panel { position: fixed; top: 12px; right: 12px; bottom: 12px; width: 500px; pointer-events: auto;
      background: #0b1020; color: #f8fafc; border-radius: 18px; box-shadow: 0 20px 60px rgba(0,0,0,.45);
      display: flex; flex-direction: column; overflow: hidden; border: 1px solid #1e293b; }
    header { padding: 12px 16px 6px; display: flex; align-items: center; gap: 10px; }
    header b { font-size: 17px; }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: #64748b; }
    .dot.ok { background: #22c55e; } .dot.busy { background: #facc15; animation: pulse 1s infinite; }
    @keyframes pulse { 50% { opacity: .3 } }
    #eye { font-size: 12px; padding: 3px 8px; border-radius: 99px; background: #1e293b; color: #94a3b8; }
    #eye.on { background: #083344; color: #67e8f9; } #eye.warn { background: #422006; color: #fdba74; }
    #status { font-size: 12px; color: #94a3b8; padding: 0 16px 8px; min-height: 18px; }
    .tabs, .utils { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 0 12px 12px; }
    .body { flex: 1; min-height: 0; padding: 0 12px 12px; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; gap: 12px; }
    .tile { position: relative; border: 3px solid #334155; background: #111a33; color: inherit; border-radius: 16px;
      padding: 16px; text-align: left; cursor: pointer; overflow: hidden; font: inherit; }
    .tile.big { font-size: 24px; font-weight: 700; line-height: 1.2; display: flex; flex-direction: column; justify-content: space-between; }
    .tile.util { min-height: 70px; font-size: 17px; font-weight: 600; text-align: center; background: #0f172a; }
    .tile.tab { min-height: 60px; text-align: center; font-weight: 700; font-size: 17px; }
    .tile.tab.on { border-color: #facc15; background: #1f2a12; color: #fde68a; }
    .tile.gazed { border-color: #facc15; }
    .tile.placeholder { visibility: hidden; }
    .tile .fill { position: absolute; left: 0; bottom: 0; height: 10px; width: 0; background: #facc15; }
    .tile .why { font-size: 14px; font-weight: 400; color: #94a3b8; }
    .tile .src { display: block; font-size: 11px; font-weight: 600; margin-bottom: 6px; min-height: 13px; color: #22d3ee; letter-spacing: .5px; text-transform: uppercase; }
    .tile.fired { background: #facc15; color: #111; }
    .rank { font-size: 12px; color: #fde68a; font-weight: 600; }
    footer { padding: 8px 12px; border-top: 1px solid #1e293b; display: flex; gap: 10px; flex-wrap: wrap; font-size: 12px; color: #94a3b8; }
    footer label { display: flex; align-items: center; gap: 5px; cursor: pointer; }
    .empty { grid-column: 1 / -1; color: #94a3b8; font-size: 15px; padding: 18px 4px; }
  </style>
  <div id="layer"></div>
  <div id="target"></div>
  <div id="panel">
    <header><span class="dot" id="dot"></span><b>GazeShop</b><span id="eye">🖱 mouse</span><span style="flex:1"></span><span id="ranker" class="rank"></span></header>
    <div id="status">Starting…</div>
    <div class="tabs" id="tabs"></div>
    <div class="body" id="body"></div>
    <div class="utils" id="utils"></div>
    <footer>
      <label><input type="checkbox" id="optBoxes"> YOLO boxes</label>
      <label><input type="checkbox" id="optSpeak" checked> Speak</label>
      <label><input type="checkbox" id="optLLM" checked> Vision ranking</label>
      <label>Dwell <select id="optDwell"><option>800</option><option>1200</option><option selected>1500</option><option>2000</option><option>2500</option></select> ms</label>
    </footer>
  </div>
  <div id="gaze" class="mouse"></div>`;
  document.documentElement.appendChild(host);
  const $ = (s) => root.querySelector(s);

  // --------------------------------------------------------- page reading
  const SEL = "a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=tab], [onclick]";

  function textOf(el) {
    const lb = el.getAttribute("aria-labelledby");
    const labelled = lb ? lb.split(/\s+/).map((i) => document.getElementById(i)?.innerText || "").join(" ") : "";
    const t = el.getAttribute("aria-label") || labelled || el.innerText || el.value || el.title ||
      el.querySelector?.("img")?.alt || el.placeholder || "";
    return t.replace(/\s+/g, " ").trim().slice(0, 90);
  }

  function visible(el, r) {
    if (r.width < 4 || r.height < 4) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && +cs.opacity > 0.05;
  }

  function collect() {
    els.clear();
    const vw = innerWidth, vh = innerHeight, panelW = 520;
    const out = [];
    let n = 0;
    for (const el of document.querySelectorAll(SEL)) {
      if (host.contains(el)) continue;
      const r = el.getBoundingClientRect();
      if (!visible(el, r)) continue;
      const id = "e" + n++;
      els.set(id, el);
      const inView = r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw - panelW;
      out.push({
        id, tag: el.tagName.toLowerCase(), role: el.getAttribute("role") || "",
        text: textOf(el), aria: el.getAttribute("aria-label") || "",
        elId: (el.id || "").replace(/[-_]/g, " "), name: el.name || "",
        inProductCard: !!el.closest('[data-component-type="s-search-result"], .product-card'),
        rect: { x: r.left, y: r.top, w: r.width, h: r.height }, inView,
      });
      if (out.length >= 400) break;
    }
    return out.sort((a, b) => b.inView - a.inView);
  }

  const send = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, res));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  async function scan() {
    if (state.busy) return;
    state.busy = true; state.selectOpts = null; state.page = 0;
    setStatus("Looking at the page…", "busy");
    const elements = collect();
    host.style.visibility = "hidden";             // keep our own UI out of YOLO's screenshot
    await frame(); await sleep(40);
    const shot = await send({ type: "capture" });
    host.style.visibility = "visible";
    const res = await send({
      type: "scan",
      payload: { url: location.href, title: document.title, screenshot: shot?.dataUrl,
        viewport: { w: innerWidth, h: innerHeight }, elements, useLLM: settings.useLLM },
    });
    state.busy = false;
    if (!res?.ok) {
      setStatus("Can't reach the GazeShop server on 127.0.0.1:8765. Is it running?", "");
      return;
    }
    const d = res.data;
    Object.assign(state, { top: d.top, all: d.all, boxes: d.boxes });
    $("#ranker").textContent = d.ranker === "vision" ? "ranked by vision model" : "quick ranking";
    setStatus(d.yolo
      ? `YOLO saw ${d.boxes.length} controls in ${d.timing.yolo} ms · ${d.timing.total} ms total`
      : `YOLO offline (DOM only) · ${d.timing.total} ms`, "ok");
    render(); drawBoxes();
  }

  // --------------------------------------------------------------- render
  function setStatus(t, cls) { $("#status").textContent = t; $("#dot").className = "dot " + (cls || ""); }
  const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const tile = (cls, act, html) => `<button class="tile ${cls}" data-act="${act}">${html}<span class="fill"></span></button>`;
  const pages = (n) => Math.max(1, Math.ceil(n / PAGE));

  function render() {
    // Tabs. Looking at the tab you're already on flips to its next page.
    const list = state.selectOpts ? state.selectOpts.opts : state.all;
    const np = pages(list.length);
    const moreLabel = state.selectOpts ? "More choices" : "All options";
    const onMore = state.tab === "all" || state.selectOpts;
    $("#tabs").innerHTML =
      tile("tab" + (onMore ? "" : " on"), state.selectOpts ? "cancelopts" : "tab:top", state.selectOpts ? "✕ Cancel" : "Best guesses") +
      tile("tab" + (onMore ? " on" : ""), "tab:all", np > 1 && onMore ? `${moreLabel} ▶ ${state.page + 1}/${np}` : moreLabel);

    let items;
    if (state.selectOpts) {
      items = state.selectOpts.opts.slice(state.page * PAGE, state.page * PAGE + PAGE)
        .map((o) => tile("big", "opt:" + state.selectOpts.opts.indexOf(o), esc(o.text)));
    } else if (state.tab === "top") {
      items = state.top.map((c) => tile("big", "do:" + c.id,
        `<span><span class="src">${c.source === "dom" ? "" : "👁 " + c.source}</span>${esc(c.label)}</span><span class="why">${esc(c.reason || "")}</span>`));
    } else {
      items = state.all.slice(state.page * PAGE, state.page * PAGE + PAGE)
        .map((c) => tile("big", "do:" + c.id, `<span>${esc(c.label)}</span>`));
    }
    while (items.length && items.length < PAGE) items.push(`<div class="tile placeholder"></div>`);
    $("#body").innerHTML = items.length ? items.join("") : `<div class="empty">Nothing found yet. Look at "Look again".</div>`;

    $("#utils").innerHTML = tile("util", "scroll:down", "▼ Scroll down") + tile("util", "scroll:up", "▲ Scroll up") +
      tile("util", "back", "◀ Go back") + tile("util", "rescan", "⟳ Look again");
  }

  function drawBoxes() {
    $("#layer").innerHTML = settings.showBoxes
      ? state.boxes.map((b) => `<div class="box" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"><span>${b.conf.toFixed(2)}</span></div>`).join("")
      : "";
  }

  const findCand = (id) => [...state.top, ...state.all].find((c) => c.id === id);

  function rectFor(id) {
    const el = els.get(id);
    if (el && el.isConnected) { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }
    return findCand(id)?.rect;
  }

  function showTarget(id) {
    const t = $("#target"), r = id && rectFor(id);
    if (!r) { t.style.display = "none"; return; }
    Object.assign(t.style, { display: "block", left: r.x - 6 + "px", top: r.y - 6 + "px", width: r.w + 12 + "px", height: r.h + 12 + "px" });
  }

  function say(t) {
    if (!settings.speak || !window.speechSynthesis) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(t));
  }

  // -------------------------------------------------------------- actions
  async function perform(act) {
    const [kind, arg] = act.split(/:(.*)/);
    if (kind === "tab") {
      const list = state.selectOpts ? state.selectOpts.opts : state.all;
      if (arg === "all" && (state.tab === "all" || state.selectOpts)) state.page = (state.page + 1) % pages(list.length);
      else { state.tab = arg; state.page = 0; }
      render(); return;
    }
    if (kind === "rescan") return scan();
    if (kind === "back") { say("Going back"); history.back(); return; }
    if (kind === "scroll") { scrollBy({ top: (arg === "down" ? 1 : -1) * innerHeight * 0.7, behavior: "smooth" }); await sleep(700); return scan(); }
    if (kind === "cancelopts") { state.selectOpts = null; state.page = 0; render(); return; }
    if (kind === "opt") {
      const { el, opts } = state.selectOpts;
      el.value = opts[+arg].value;
      el.dispatchEvent(new Event("change", { bubbles: true }));
      say("Chose " + opts[+arg].text);
      state.selectOpts = null; await sleep(800); return scan();
    }
    if (kind !== "do") return;

    const c = findCand(arg), el = els.get(arg);
    say(c?.label || "OK");
    setStatus(`Doing: ${c?.label}…`, "busy");

    // Dropdowns can't be driven by gaze natively, so their options become tiles.
    if (el?.tagName === "SELECT") {
      state.selectOpts = { el, opts: [...el.options].map((o) => ({ text: o.text.trim(), value: o.value })) };
      state.page = 0;
      render(); setStatus(`Pick an option for: ${c?.label}`, "ok"); return;
    }

    if (el?.isConnected) { el.scrollIntoView({ block: "center", behavior: "smooth" }); await sleep(450); }
    const r = rectFor(arg);
    showTarget(arg); await sleep(350);
    let ok = false;
    if (r) {
      // Computer use: a real mouse click at the element's centre via the DevTools protocol.
      const res = await send({ type: "click", x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2) });
      ok = !!res?.ok;
      if (!ok) console.warn("[GazeShop] trusted click failed, falling back:", res?.error);
    }
    if (!ok && el) el.click();
    showTarget(null);
    await sleep(1500);
    scan(); // if we navigated, the new page's script takes over instead
  }

  // ----------------------------------------------------------- gaze input
  // Eye tracker (gaze.py via background.js) when it's sending; the mouse otherwise.
  const EYE_STALE_MS = 700;
  let mouse = { x: -1, y: -1 }, eye = { x: -1, y: -1, t: 0, face: false, lastMsg: 0 };
  addEventListener("mousemove", (e) => { mouse = { x: e.clientX, y: e.clientY }; }, { passive: true });

  chrome.runtime.onMessage.addListener((m) => {
    if (m.type === "toggle") window.__gazeshop.toggle();
    if (m.type !== "gaze") return;
    eye.lastMsg = performance.now();
    eye.face = m.face;
    if (!m.face || m.blink) return;
    // Screen fraction -> viewport CSS px. (outer - inner) is the browser chrome around the page.
    const side = Math.max(0, (outerWidth - innerWidth) / 2);
    const topChrome = Math.max(0, outerHeight - innerHeight - side);
    eye.x = m.x * screen.width - (screenX - (screen.availLeft || 0)) - side;
    eye.y = m.y * screen.height - (screenY - (screen.availTop || 0)) - topChrome;
    eye.t = performance.now();
  });

  function gazePoint(now) {
    if (now - eye.lastMsg < EYE_STALE_MS) {
      return { mode: eye.face ? "eye" : "noface", x: eye.x, y: eye.y, fresh: now - eye.t < EYE_STALE_MS };
    }
    return { mode: "mouse", x: mouse.x, y: mouse.y, fresh: mouse.x >= 0 };
  }

  // Webcam gaze is off by ~100-200 px, so: if the point is near the panel, snap to the closest tile.
  const SNAP_PX = 110;
  function pickTile(p) {
    if (!p.fresh || host.style.display === "none") return null;
    const pr = $("#panel").getBoundingClientRect();
    if (p.x < pr.left - SNAP_PX || p.x > pr.right + SNAP_PX || p.y < pr.top - SNAP_PX || p.y > pr.bottom + SNAP_PX) return null;
    let best = null, bestD = Infinity;
    for (const t of root.querySelectorAll(".tile[data-act]")) {
      const r = t.getBoundingClientRect();
      const dx = Math.max(r.left - p.x, 0, p.x - r.right), dy = Math.max(r.top - p.y, 0, p.y - r.bottom);
      const d = Math.hypot(dx, dy);
      if (d < bestD) { bestD = d; best = t; }
    }
    return bestD <= (p.mode === "eye" ? SNAP_PX : 0) ? best : null;
  }

  // ------------------------------------------------------- dwell selection
  // Grace period: a brief flick away (saccade, tracker jitter) doesn't reset progress.
  let cur = null, curT0 = 0, lastSeen = 0, lastMode = "";
  function loop(now) {
    if (!chrome.runtime?.id || !host.isConnected) { host.remove(); return; } // extension reloaded: retire quietly
    const p = gazePoint(now);
    const g = $("#gaze");
    g.className = p.mode === "mouse" ? "mouse" : "eye";
    g.style.display = p.fresh ? "block" : "none";
    g.style.left = p.x + "px"; g.style.top = p.y + "px";
    if (p.mode !== lastMode) {
      lastMode = p.mode;
      const pill = $("#eye");
      pill.textContent = { eye: "👁 eye tracker", noface: "👁 no face seen", mouse: "🖱 mouse" }[p.mode];
      pill.className = { eye: "on", noface: "warn", mouse: "" }[p.mode];
    }

    const hit = pickTile(p);
    const grace = p.mode === "mouse" ? 80 : 350;
    if (hit && hit === cur) lastSeen = now;
    else if (now - lastSeen > grace || !cur) {
      if (cur) { cur.classList.remove("gazed"); cur.querySelector(".fill").style.width = "0"; }
      cur = hit; curT0 = now; lastSeen = now;
      if (cur) {
        cur.classList.add("gazed");
        const a = cur.dataset.act;
        showTarget(a.startsWith("do:") ? a.slice(3) : null);
      } else showTarget(null);
    }
    if (cur && !state.busy && cur.isConnected) {
      const prog = Math.min(1, (now - curT0) / settings.dwellMs);
      cur.querySelector(".fill").style.width = prog * 100 + "%";
      if (prog >= 1) {
        cur.classList.add("fired");
        const act = cur.dataset.act;
        curT0 = now + 1e9; // don't re-fire while still looking
        setTimeout(() => perform(act), 120);
      }
    } else if (cur && !cur.isConnected) cur = null; // tiles were re-rendered
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Clicking a tile still works for carers / testing.
  root.addEventListener("click", (e) => { const t = e.target.closest(".tile[data-act]"); if (t) perform(t.dataset.act); });

  // -------------------------------------------------------------- options
  $("#optBoxes").onchange = (e) => { settings.showBoxes = e.target.checked; drawBoxes(); };
  $("#optSpeak").onchange = (e) => { settings.speak = e.target.checked; };
  $("#optLLM").onchange = (e) => { settings.useLLM = e.target.checked; scan(); };
  $("#optDwell").onchange = (e) => { settings.dwellMs = +e.target.value; };
  addEventListener("scroll", () => { if (settings.showBoxes) { state.boxes = []; drawBoxes(); } }, { passive: true });

  window.__gazeshop = {
    toggle() {
      const on = host.style.display === "none";
      host.style.display = on ? "" : "none";
      chrome.storage.local.set({ gazeshopOpen: on });
      if (on) scan();
    },
  };

  send({ type: "hello" }); // wakes the service worker so it (re)connects to the eye tracker
  chrome.storage.local.get("gazeshopOpen", ({ gazeshopOpen }) => {
    if (gazeshopOpen === false) host.style.display = "none";
    else { render(); scan(); }
  });
})();
