// Direct game controls: press keys into the tab over CDP, no agent in the loop, so it feels instant.
import { Page } from "./cdp.js";

const pages = new Map();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function pressKeys(tabId, keys, hold = 90) {
  let p = pages.get(tabId);
  if (!p) { p = new Page(tabId); pages.set(tabId, p); }
  await p.attach();
  for (const k of keys) { await p.key(k, hold > 120 ? hold : 0); await sleep(40); }
}

export async function releaseGame(tabId) {
  const p = pages.get(tabId);
  if (p) { await p.detach?.().catch?.(() => {}); pages.delete(tabId); }
}
