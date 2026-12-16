// Playwright-style page driver over the Chrome DevTools Protocol (chrome.debugger).
// CDP input events are trusted, so they work on sites that ignore synthetic DOM events
// (React apps, WhatsApp's contenteditable, chess.com drag and drop).

const KEYS = {
  Enter: [13, "\r"], Tab: [9], Escape: [27], Backspace: [8], Delete: [46], Space: [32, " "],
  ArrowUp: [38], ArrowDown: [40], ArrowLeft: [37], ArrowRight: [39],
  PageUp: [33], PageDown: [34], Home: [36], End: [35],
};
const MOD = { Alt: 1, Control: 2, Ctrl: 2, Meta: 4, Cmd: 4, Shift: 8 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Page {
  constructor(tabId) {
    this.tabId = tabId;
    this.attached = false;
    this.onDetach = null;
    this._detach = (src, reason) => {
      if (src.tabId !== this.tabId) return;
      this.attached = false;
      this.onDetach?.(reason);
    };
  }

  async attach() {
    if (this.attached) return;
    try {
      await chrome.debugger.attach({ tabId: this.tabId }, "1.3");
    } catch (e) {
      if (!/already attached/i.test(e.message)) throw e;
    }
    this.attached = true;
    chrome.debugger.onDetach.addListener(this._detach);
    await this.send("Page.enable").catch(() => {});
  }

  async detach() {
    chrome.debugger.onDetach.removeListener(this._detach);
    if (this.attached) await chrome.debugger.detach({ tabId: this.tabId }).catch(() => {});
    this.attached = false;
  }

  send(method, params = {}) {
    return chrome.debugger.sendCommand({ tabId: this.tabId }, method, params);
  }

  /** CSS-pixel viewport size (what normalised 0–1000 coordinates are scaled against). */
  async viewport() {
    const m = await this.send("Page.getLayoutMetrics");
    const v = m.cssVisualViewport || m.layoutViewport;
    return { w: v.clientWidth, h: v.clientHeight };
  }

  /** Viewport screenshot, downscaled to at most `maxW` px wide, as a JPEG data URL. */
  async screenshot(maxW = 1280) {
    const { data } = await this.send("Page.captureScreenshot", { format: "jpeg", quality: 70 });
    return shrink(`data:image/jpeg;base64,${data}`, maxW);
  }

  async move(x, y) { await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); }

  async click(x, y, { count = 1, button = "left" } = {}) {
    await this.move(x, y);
    await sleep(60);
    for (let i = 1; i <= count; i++) {
      await this.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button, clickCount: i });
      await this.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button, clickCount: i });
    }
  }

  async drag(x1, y1, x2, y2) {
    await this.move(x1, y1);
    await this.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x1, y: y1, button: "left", clickCount: 1 });
    const n = 12;
    for (let i = 1; i <= n; i++) {
      await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x1 + ((x2 - x1) * i) / n, y: y1 + ((y2 - y1) * i) / n, button: "left", buttons: 1 });
      await sleep(16);
    }
    await this.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x2, y: y2, button: "left", clickCount: 1 });
  }

  async type(text) { await this.send("Input.insertText", { text }); }

  /** "Enter", "Tab", "Control+a", "Shift+Tab", "Meta+Enter", or a single character. */
  async key(combo, holdMs = 0) {
    const parts = String(combo).split("+").map((s) => s.trim()).filter(Boolean);
    const key = parts.pop() || "Enter";
    const modifiers = parts.reduce((m, p) => m | (MOD[p] || 0), 0);
    if ((modifiers & (MOD.Control | MOD.Meta)) && key.toLowerCase() === "a") {
      await this.send("Input.dispatchKeyEvent", { type: "keyDown", key: "a", code: "KeyA", modifiers, windowsVirtualKeyCode: 65, commands: ["selectAll"] });
      await this.send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA", modifiers, windowsVirtualKeyCode: 65 });
      return;
    }
    const named = KEYS[key];
    const ch = key.length === 1 ? key : undefined;
    const vk = named ? named[0] : ch ? ch.toUpperCase().charCodeAt(0) : 0;
    const text = named?.[1] ?? (modifiers & ~MOD.Shift ? undefined : ch);
    const code = named ? (key === "Space" ? "Space" : key) : ch && /[a-z]/i.test(ch) ? `Key${ch.toUpperCase()}` : undefined;
    const keyName = key === "Space" ? " " : key;
    await this.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: keyName, code, modifiers, windowsVirtualKeyCode: vk, text, unmodifiedText: text });
    if (holdMs) await sleep(holdMs);
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", key: keyName, code, modifiers, windowsVirtualKeyCode: vk });
  }

  async scroll(x, y, dx, dy) {
    await this.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: dx, deltaY: dy });
  }

  async navigate(url) {
    await this.send("Page.navigate", { url });
    await this.settle(10_000);
  }

  async back() {
    // The navigation can tear down the context mid-call ("Inspected target navigated"); that's success.
    await this.send("Runtime.evaluate", { expression: "setTimeout(() => history.back(), 0)" }).catch(() => {});
    await this.settle(8000);
  }

  /**
   * Pick an option in the <select> at (x, y) by its visible text, like Playwright's selectOption.
   * Native dropdown popups are not in screenshots, so clicking through them is unreliable.
   */
  async selectOption(x, y, option) {
    const expression = `(() => {
      let el = document.elementFromPoint(${x}, ${y});
      while (el && el.tagName === "LABEL" && el.control) el = el.control;
      const sel = el && (el.tagName === "SELECT" ? el : el.closest("select") || el.querySelector?.("select"));
      if (!sel) return { ok: false, why: "No dropdown (<select>) at that point" };
      const want = ${JSON.stringify(String(option))}.trim().toLowerCase();
      const opts = [...sel.options];
      const o = opts.find((o) => o.text.trim().toLowerCase() === want) || opts.find((o) => o.text.toLowerCase().includes(want) || o.value.toLowerCase() === want);
      if (!o) return { ok: false, why: "No option matching. Options: " + opts.map((o) => o.text.trim()).join(", ") };
      sel.focus();
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
      set.call(sel, o.value);
      sel.dispatchEvent(new Event("input", { bubbles: true }));
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      return { ok: true, text: o.text.trim() };
    })()`;
    const r = await this.send("Runtime.evaluate", { expression, returnByValue: true });
    return r?.result?.value ?? { ok: false, why: "Could not read the page" };
  }

  /** Wait for the document to finish loading (bounded), plus a beat for client-side rendering. */
  async settle(maxMs = 4000) {
    const t0 = Date.now();
    await sleep(350);
    while (Date.now() - t0 < maxMs) {
      try {
        const r = await this.send("Runtime.evaluate", { expression: "document.readyState", returnByValue: true });
        if (r?.result?.value === "complete") break;
      } catch { /* mid-navigation */ }
      await sleep(250);
    }
    await sleep(450);
  }
}

/** Downscale a data-URL image so its width is at most maxW. Returns { url, w, h }. */
export async function shrink(dataUrl, maxW = 1280) {
  const blob = await (await fetch(dataUrl)).blob();
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, maxW / bmp.width);
  const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
  if (s === 1) return { url: dataUrl, w, h };
  const c = new OffscreenCanvas(w, h);
  c.getContext("2d").drawImage(bmp, 0, 0, w, h);
  const out = await c.convertToBlob({ type: "image/jpeg", quality: 0.75 });
  const buf = new Uint8Array(await out.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { url: `data:image/jpeg;base64,${btoa(bin)}`, w, h };
}
