// End-to-end check of the built extension in Playwright's Chromium:
//  1. the gaze model (tfjs + MediaPipe WASM) loads under the MV3 CSP with a fake camera,
//  2. the page overlay draws the 2×2 / 3×3 grid,
//  3. The vision model suggests actions for a local form page (needs VISION_API_KEY in ../.env),
//  4. a vision-model agent fills in and submits the form, answering its ask_user prompt with Yes.
// Run: npm run build && npm run test:e2e        Screenshots land in test-results/.
import { chromium } from "playwright";
import http from "node:http";
import { readFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dist = path.join(root, "dist");
const out = path.join(root, "test-results");
mkdirSync(out, { recursive: true });

const env = {};
const envFile = path.resolve(root, "..", ".env");
if (existsSync(envFile)) for (const l of readFileSync(envFile, "utf8").split("\n")) {
  const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
}
const hKey = process.env.VISION_API_KEY || env.VISION_API_KEY || "";
const mKey = process.env.VOXTRAL_API_KEY || env.VOXTRAL_API_KEY || env.MISTRAL_API_KEY || "";

const fixture = readFileSync(path.join(import.meta.dirname, "fixtures", "form.html"));
const server = http.createServer((_q, r) => { r.writeHead(200, { "Content-Type": "text/html" }); r.end(fixture); }).listen(0);
const pageUrl = `http://localhost:${server.address().port}/form.html`;

const ctx = await chromium.launchPersistentContext("", {
  headless: !process.env.HEADED, channel: "chromium", executablePath: process.env.CHROMIUM_PATH || undefined, viewport: null, // no emulation: the extension must see the real window, as in normal Chrome
  args: ["--window-size=1280,900", `--disable-extensions-except=${dist}`, `--load-extension=${dist}`, "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? "PASS" : "FAIL"}  ${msg}`); if (!ok) failed++; };

try {
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent("serviceworker");
  const extId = new URL(sw.url()).host;

  const page = await ctx.newPage();
  await page.goto(pageUrl);
  await page.waitForTimeout(500);
  const tabId = await sw.evaluate(async (u) => (await chrome.tabs.query({ url: u }))[0]?.id, pageUrl);
  check(!!tabId, `found test tab ${tabId}`);

  const panel = await ctx.newPage();
  const errors = [];
  panel.on("pageerror", (e) => errors.push(e.message));
  panel.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await panel.goto(`chrome-extension://${extId}/sidepanel.html?tab=${tabId}`);
  await panel.evaluate(async (s) => chrome.storage.local.set(s), { hKey, mistralKey: mKey, onboarded: false, muted: true, profile: "Name: Ada Lovelace\nEmail: ada@example.com" });
  await panel.reload();
  await panel.waitForSelector(".ob-title");
  await panel.screenshot({ path: path.join(out, "1-onboarding.png") });
  check(true, "setup renders");
  await panel.waitForTimeout(1500); // let the panel find the test tab, or "Set up" opens a page for calibration

  // Camera + model under MV3 CSP. Setup only moves on to positioning once the tracker has started.
  await panel.getByRole("button", { name: "Set up" }).click();
  await panel.getByRole("button", { name: "Turn on camera" }).click();
  await panel.waitForFunction(() => /Looking for your face|Move a little closer|Move back a little|Hold still/.test(document.querySelector(".ob-title")?.textContent || ""), null, { timeout: 90_000 }).then(
    () => check(true, "gaze model loaded (tfjs + MediaPipe WASM) with fake camera"),
    async () => check(false, `gaze model did not load: ${(await panel.innerText("body")).slice(0, 400)}`),
  );
  await panel.screenshot({ path: path.join(out, "2-camera.png") });

  // Home view with suggestions
  // In real use the page is the visible tab; here the panel is a tab too, so bring the page forward
  // (captureVisibleTab screenshots whichever tab is visible).
  await page.bringToFront();
  await panel.evaluate(async () => chrome.storage.local.set({ onboarded: true }));
  await panel.waitForSelector(".tile");
  if (hKey) await panel.waitForFunction(() => /Suggested by the vision model|Using presets/.test(document.body.innerText), null, { timeout: 90_000 }).catch(() => {});
  const src = await panel.locator(".actions-head .muted").first().innerText();
  const why = await panel.locator("text=Using presets").innerText().catch(() => "");
  check(!hKey || /Suggested by the vision model/.test(src), `suggestions: "${src}" ${why}`);
  const titles2 = await panel.locator(".tile .t").allInnerTexts();
  check(titles2.length === 4, `4 tiles: ${titles2.join(" | ")}`);
  await panel.screenshot({ path: path.join(out, "3-home-4.png") });

  await panel.locator(".seg button", { hasText: "9" }).click();
  await panel.waitForFunction(() => document.querySelectorAll(".tile").length === 9);
  await panel.waitForTimeout(1000); // debounce before the new suggestion request starts
  await panel.waitForFunction(() => !/Vision model is reading/.test(document.body.innerText), null, { timeout: 90_000 });
  check((await panel.locator(".tile").count()) === 9, `9 tiles: ${(await panel.locator(".tile .t").allInnerTexts()).join(" | ")}`);
  await panel.screenshot({ path: path.join(out, "4-home-9.png") });
  await panel.locator(".seg button", { hasText: "4" }).click();
  await panel.waitForTimeout(1500); // let the panel finish syncing the overlay before we drive it by hand

  // Overlay: draw a 3×3 grid on the page directly (calibration needs a real face)
  await panel.evaluate(async (id) => {
    await chrome.tabs.sendMessage(id, { eyenav: true, type: "grid", visible: true, grid: 3, mode: "control", labels: [{ emoji: "🏨", title: "Find a hotel", detail: "London" }, { emoji: "✈️", title: "Book a flight", detail: "Paris" }] });
    await chrome.tabs.sendMessage(id, { eyenav: true, type: "gaze", x: 0.2, y: 0.2, cell: 0, blink: 0.6 });
    await chrome.tabs.sendMessage(id, { eyenav: true, type: "agent:status", text: "Wink Wink, Nudge Nudge: Fill in the form", state: "running" });
    await chrome.tabs.sendMessage(id, { eyenav: true, type: "agent:cursor", x: 640, y: 300, kind: "click", label: "Submit application button" });
  }, tabId);
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(out, "5-overlay.png") });
  const overlay = await page.evaluate(() => !!document.querySelector("eyenav-overlay"));
  check(overlay, "overlay attached to the page");
  await panel.evaluate(async (id) => {
    await chrome.tabs.sendMessage(id, { eyenav: true, type: "grid", visible: false });
    await chrome.tabs.sendMessage(id, { eyenav: true, type: "agent:status", state: null });
  }, tabId);

  // Agent run
  if (hKey) {
    await panel.fill(".ask .input", "Fill in this form: full name and email from my profile, choose the Accessibility track, then submit it.");
    await panel.locator(".ask button[type=submit]").click();
    if (process.env.DEBUG) await page.evaluate(() => {
      window.__log = [];
      for (const t of ["mousedown", "mouseup", "click", "focusin", "focusout"]) {
        addEventListener(t, (e) => window.__log.push(`${t}:${e.target.id || e.target.tagName}@${e.clientX ?? ""},${e.clientY ?? ""}${e.isTrusted ? "" : "(synthetic)"}`), true);
      }
    });
    page.on("framenavigated", (f) => { if (f === page.mainFrame()) console.log(`      (page navigated: ${f.url()})`); });
    const t0 = Date.now();
    let answered = false;
    while (Date.now() - t0 < 300_000) {
      if (await panel.locator(".confirm .btn.primary").isVisible().catch(() => false)) { await panel.locator(".confirm .btn.primary").click(); console.log("      (answered ask_user: Yes)"); }
      if (await panel.locator(".answer").isVisible().catch(() => false)) { answered = true; break; }
      await panel.waitForTimeout(1000);
      if (process.env.DEBUG) {
        const st = await page.evaluate(() => [window.__log?.splice(0).join(" "), document.getElementById("name")?.value, document.getElementById("email")?.value, document.getElementById("track")?.value, document.activeElement?.id || document.activeElement?.tagName, document.hasFocus()].join(" | ")).catch(() => "?");
        const last = await panel.locator(".timeline li").last().innerText().catch(() => "");
        console.log(`      [${Math.round((Date.now() - t0) / 1000)}s] ${st} :: ${last.replace(/\s+/g, " ").slice(0, 70)}`);
      }
    }
    const steps = await panel.locator(".timeline li").allInnerTexts();
    console.log(steps.map((s) => `      · ${s.replace(/\s+/g, " ")}`).join("\n"));
    await panel.screenshot({ path: path.join(out, "6-run.png") });
    await page.screenshot({ path: path.join(out, "7-page-after.png") });
    const ok = await page.locator("#ok").innerText().catch(() => "");
    check(answered, `agent answered: ${answered ? await panel.locator(".answer").innerText() : "(timeout)"}`);
    check(/Ada Lovelace/.test(ok) && /ada@example\.com/.test(ok), `form submitted with profile data: "${ok}"`);
    check(await page.evaluate(() => document.getElementById("track").value) === "Accessibility", "track selected");
  } else console.log("SKIP  agent run (no VISION_API_KEY)");

  // MediaPipe logs its XNNPACK INFO line through console.error; it is not an error.
  const real = errors.filter((e) => !/favicon|XNNPACK delegate|Failed to load resource.*(mistral|api\.)/i.test(e));
  check(real.length === 0, `no panel errors${real.length ? `: ${real.slice(0, 5).join(" || ")}` : ""}`);
} finally {
  await ctx.close();
  server.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
