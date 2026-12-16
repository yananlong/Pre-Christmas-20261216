// A short summary of what is on screen, for the action suggester.
// Text in the viewport only, so the model reads what the user sees, not the whole page.
export function describePage(host) {
  const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; };
  const clean = (s) => (s || "").trim().replace(/\s+/g, " ");
  const pick = (sel, n) => [...document.querySelectorAll(sel)].filter(vis)
    .map((e) => clean(e.innerText || e.value || e.placeholder || e.getAttribute("aria-label"))).filter(Boolean).slice(0, n);
  return {
    title: document.title, url: location.href, w: innerWidth, h: innerHeight,
    headings: pick("h1,h2,h3", 12),
    controls: pick("button,a[role=button],[role=tab],[role=menuitem],input[type=submit],input[type=button],select", 30),
    fields: [...document.querySelectorAll("input:not([type=hidden]):not([type=submit]):not([type=button]),textarea,select")].filter(vis)
      .map((e) => clean(e.labels?.[0]?.innerText || e.getAttribute("aria-label") || e.placeholder || e.name)).filter(Boolean).slice(0, 15),
    text: visibleText(1500, host),
  };
}

function visibleText(max, host) {
  const out = []; let len = 0;
  const w = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
  for (let nd = w.nextNode(); nd && len < max; nd = w.nextNode()) {
    const t = nd.textContent.replace(/\s+/g, " ").trim();
    if (t.length < 2 || !nd.parentElement || host.contains(nd.parentElement)) continue;
    const r = nd.parentElement.getBoundingClientRect();
    if (r.width === 0 || r.bottom < 0 || r.top > innerHeight) continue;
    const st = getComputedStyle(nd.parentElement);
    if (st.visibility === "hidden" || st.display === "none") continue;
    out.push(t); len += t.length + 1;
  }
  return out.join(" ").slice(0, max);
}
