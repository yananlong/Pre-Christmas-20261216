// Talking to the page overlay (content.js) in the tab the side panel is looking at.

let currentTab = null;

/** The active tab of the side panel's window. */
export async function activeTab() {
  // Tests open the panel as a normal tab and pin the page under test with ?tab=<id>.
  const pinned = Number(new URLSearchParams(location.search).get("tab"));
  if (pinned) { currentTab = await chrome.tabs.get(pinned).catch(() => null); return currentTab; }
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  currentTab = t ?? null;
  return currentTab;
}

export const isScriptable = (url = "") => /^(https?|file):/.test(url) && !/^https:\/\/chromewebstore\.google\.com/.test(url);

/** Make sure the overlay is running (tabs opened before install don't have it yet). */
export async function ensureOverlay(tabId) {
  try {
    const r = await chrome.tabs.sendMessage(tabId, { glance: true, type: "ping" });
    if (r?.ok) return r;
  } catch { /* not injected yet */ }
  await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
  return chrome.tabs.sendMessage(tabId, { glance: true, type: "ping" });
}

/** Fire-and-forget message to the overlay. Never throws (the page may be navigating). */
export function toPage(type, payload = {}, tabId = currentTab?.id) {
  if (tabId == null) return Promise.resolve(null);
  return chrome.tabs.sendMessage(tabId, { glance: true, type, ...payload }).catch(() => null);
}

/** Hide the overlay while a screenshot is taken, so the model sees the page only. */
export async function withOverlayHidden(tabId, fn) {
  await toPage("hide", { hidden: true }, tabId);
  try { return await fn(); } finally { toPage("hide", { hidden: false }, tabId); }
}
