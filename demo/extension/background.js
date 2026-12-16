// GazeShop service worker: screenshots, talking to the local YOLO server, and
// "computer use" — real (trusted) mouse clicks via the Chrome DevTools protocol.
const SERVER = "http://127.0.0.1:8765";
const attached = new Set();

chrome.action.onClicked.addListener(async (tab) => {
  // Chrome forbids extensions on its own pages (chrome://, the Web Store, etc.).
  if (!/^https?:|^file:/.test(tab.url || "")) {
    chrome.action.setBadgeText({ tabId: tab.id, text: "✕" });
    chrome.action.setTitle({ tabId: tab.id, title: "GazeShop can't run on Chrome's own pages. Open a shop page." });
    return;
  }
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "toggle" });
  } catch {
    // Not an auto-injected site: inject on demand.
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] })
      .catch((e) => console.warn("[GazeShop] can't inject here:", e.message));
  }
});

// After installing or reloading the extension, Chrome leaves stale copies of the old content script
// in open tabs. Inject the fresh one so a reload takes effect without refreshing every page.
chrome.runtime.onInstalled.addListener(async () => {
  const urls = chrome.runtime.getManifest().content_scripts.flatMap((c) => c.matches);
  for (const tab of await chrome.tabs.query({ url: urls })) {
    chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] }).catch(() => {});
  }
});

chrome.tabs.onRemoved.addListener((id) => attached.delete(id));
chrome.debugger.onDetach.addListener((src) => attached.delete(src.tabId));

async function ensureAttached(tabId) {
  if (attached.has(tabId)) return;
  try {
    await chrome.debugger.attach({ tabId }, "1.3");
  } catch (e) {
    if (!String(e).includes("Already attached")) throw e;
  }
  attached.add(tabId);
}

async function trustedClick(tabId, x, y) {
  await ensureAttached(tabId);
  const send = (type, extra = {}) =>
    chrome.debugger.sendCommand({ tabId }, "Input.dispatchMouseEvent", {
      type, x, y, button: "left", clickCount: 1, ...extra,
    });
  await send("mouseMoved", { button: "none" });
  await send("mousePressed");
  await new Promise((r) => setTimeout(r, 60));
  await send("mouseReleased");
}

// ------------------------------------------------ eye tracker bridge ----
// gaze.py streams {x, y} as fractions of the screen; we forward each sample to the active tab.
const GAZE_WS = "ws://127.0.0.1:8766";
let gazeWs = null, activeTabId = null;

async function refreshActiveTab() {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  activeTabId = t?.id ?? null;
}
chrome.tabs.onActivated.addListener(({ tabId }) => { activeTabId = tabId; });
chrome.windows.onFocusChanged.addListener(refreshActiveTab);

function connectGaze() {
  if (gazeWs && gazeWs.readyState <= 1) return;
  gazeWs = new WebSocket(GAZE_WS);
  gazeWs.onopen = refreshActiveTab;
  gazeWs.onmessage = (e) => {
    if (activeTabId == null) return;
    chrome.tabs.sendMessage(activeTabId, { type: "gaze", ...JSON.parse(e.data) }).catch(() => {});
  };
  gazeWs.onclose = () => { gazeWs = null; setTimeout(connectGaze, 2000); };
  gazeWs.onerror = () => {};
}
connectGaze();
chrome.runtime.onStartup.addListener(connectGaze);
// Content scripts ping on load, which also wakes this worker and reconnects if needed.

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === "hello") { connectGaze(); if (sender.tab) activeTabId = sender.tab.id; reply({ ok: true }); return; }
  (async () => {
    try {
      if (msg.type === "capture") {
        const dataUrl = await chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: "jpeg", quality: 70 });
        reply({ ok: true, dataUrl });
      } else if (msg.type === "scan") {
        const r = await fetch(`${SERVER}/scan`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(msg.payload),
        });
        reply({ ok: r.ok, data: await r.json() });
      } else if (msg.type === "health") {
        const r = await fetch(`${SERVER}/health`);
        reply({ ok: true, data: await r.json() });
      } else if (msg.type === "click") {
        await trustedClick(sender.tab.id, msg.x, msg.y);
        reply({ ok: true });
      }
    } catch (e) {
      reply({ ok: false, error: String(e) });
    }
  })();
  return true; // async reply
});
