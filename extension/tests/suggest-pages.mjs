// Runs the real suggestion prompt (src/lib/suggestPrompt.js) against live pages: screenshot + page
// summary → vision model → actions. Prints each page's actions and saves screenshots to test-results/suggest/.
// Run: node tests/suggest-pages.mjs [url ...]     Needs VISION_API_KEY in ../.env.
import { chromium } from "playwright";
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SCHEMA, buildSuggestPrompt, parseSuggestions } from "../src/lib/suggestPrompt.js";
import { VISION_API_URL } from "../src/lib/vision.js";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "test-results", "suggest"); mkdirSync(out, { recursive: true });
const env = {}; const ef = path.resolve(root, "..", ".env");
if (existsSync(ef)) for (const l of readFileSync(ef, "utf8").split("\n")) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, ""); }
const key = process.env.VISION_API_KEY || env.VISION_API_KEY;
const N = Number(process.env.N || 9);
const fixture = "file://" + path.join(import.meta.dirname, "fixtures", "form.html");
const URLS = process.argv.slice(2).length ? process.argv.slice(2) : [
  "https://www.google.com/search?q=hotels+in+london", "https://www.chess.com/", "https://www.chess.com/puzzles",
  "https://www.encodeclub.com/", "https://en.wikipedia.org/wiki/London", "https://www.booking.com/", fixture,
];

const describe = () => {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; };
  const pick = (sel, n) => [...document.querySelectorAll(sel)].filter(vis).map((e) => (e.innerText || e.value || e.placeholder || e.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ")).filter(Boolean).slice(0, n);
  const text = []; let len = 0; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let nd = w.nextNode(); nd && len < 1500; nd = w.nextNode()) { const t = nd.textContent.replace(/\s+/g, " ").trim(); if (t.length < 2 || !nd.parentElement) continue; const r = nd.parentElement.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) continue; text.push(t); len += t.length + 1; }
  return {
    title: document.title, url: location.href, headings: pick("h1,h2,h3", 12),
    controls: pick("button,a[role=button],[role=tab],[role=menuitem],input[type=submit],input[type=button],select", 30),
    fields: [...document.querySelectorAll("input:not([type=hidden]):not([type=submit]):not([type=button]),textarea,select")].filter(vis).map((e) => (e.labels?.[0]?.innerText || e.getAttribute("aria-label") || e.placeholder || e.name || "").trim()).filter(Boolean).slice(0, 15),
    text: text.join(" ").slice(0, 1500),
  };
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-GB", userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36" });
const results = [];
for (const [i, url] of URLS.entries()) {
  const page = await ctx.newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForLoadState("load", { timeout: 10_000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const info = await page.evaluate(describe);
    const jpg = await page.screenshot({ type: "jpeg", quality: 75 });
    writeFileSync(path.join(out, `${i}.jpg`), jpg);
    const prompt = buildSuggestPrompt({ info, n: N, profile: "" });
    let r, body;
    for (let a = 0; a < 6; a++) {
      r = await fetch(VISION_API_URL, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({
        model: process.env.MODEL || "holo3-1-35b-a3b", max_tokens: 3000, temperature: 0.2, chat_template_kwargs: { enable_thinking: false }, structured_outputs: { json: SCHEMA(N) },
        messages: [{ role: "user", content: [{ type: "image_url", image_url: { url: `data:image/jpeg;base64,${jpg.toString("base64")}` } }, { type: "text", text: prompt }] }],
      }) });
      if (r.status !== 429 && r.status < 500) break;
      await new Promise((s) => setTimeout(s, 8000 * (a + 1)));
    }
    body = await r.json();
    if (!r.ok) throw new Error(`${r.status} ${JSON.stringify(body).slice(0, 200)}`);
    const { page: kind, actions, dropped } = parseSuggestions(body.choices?.[0]?.message?.content, N, info);
    results.push({ url, title: info.title, kind, actions });
    console.log(`\n## [${i}] ${info.title.slice(0, 60)}  (${url})\n   page: ${kind?.kind} — ${kind?.purpose}`);
    for (const a of actions) console.log(`   ${a.emoji} ${a.title} · ${a.detail}  [anchor: ${a.anchor}]\n        → ${a.task}`);
    if (dropped.length) console.log(`   (dropped, not on page: ${dropped.join(", ")})`);
    if (actions.length < N) console.log(`   !! only ${actions.length}/${N} actions`);
  } catch (e) { console.log(`\n## [${i}] ${url}\n   ERROR ${e.message}`); results.push({ url, error: e.message }); }
  await page.close();
}
writeFileSync(path.join(out, "results.json"), JSON.stringify(results, null, 2));
await browser.close();
