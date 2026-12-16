// Wink Wink, Nudge Nudge background service worker.
//  - toolbar icon click  → toggle the board in the active tab
//  - Alt+G (manifest "commands") → same
//  - "glance:say" messages from content scripts → logged here; this is the backend hook
const toggleInTab = async (tabId) => {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "glance:toggle" });
  } catch (e) {
    // Content script not injected (chrome:// pages, Web Store, …) — nothing to toggle.
    console.warn("[glance] cannot reach tab", tabId, String(e));
  }
};

chrome.action.onClicked.addListener((tab) => { if (tab.id != null) toggleInTab(tab.id); });

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-glance") return;
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (tab?.id != null) toggleInTab(tab.id);
});

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === "glance:say") {
    console.log("[glance:say]", JSON.stringify({ ...msg, tab: sender.tab?.id, title: sender.tab?.title }));
  }
});
