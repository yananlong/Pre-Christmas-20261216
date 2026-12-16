const DEFAULT_SERVER = "http://localhost:8787";
const getServer = async () => (await chrome.storage.local.get("server")).server || DEFAULT_SERVER;

chrome.action.onClicked.addListener((tab) => {
  if (tab.id) chrome.tabs.sendMessage(tab.id, { type: "toggle" }).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg.type === "api") {
      const res = await fetch(`${await getServer()}/api${msg.path}`, msg.body
        ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(msg.body) }
        : undefined);
      const j = await res.json().catch(() => ({}));
      return res.ok ? { data: j } : { error: j.error || `HTTP ${res.status}` };
    }
    if (msg.type === "capture") {
      const dataUrl = await chrome.tabs.captureVisibleTab(sender.tab.windowId, { format: "jpeg", quality: 80 });
      return { dataUrl };
    }
  })().then(sendResponse, (e) => sendResponse({ error: e.message.includes("Failed to fetch") ? "Can't reach the GazeAid server — run `npm run server`." : e.message }));
  return true; // async response
});
