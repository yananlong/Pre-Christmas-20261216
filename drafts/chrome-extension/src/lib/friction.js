// Friction heuristics. Mouse/keyboard/DOM signals stand in for gaze for now:
// the detector emits {kind, detail, field} through onFriction, so a real
// eye-tracking source (e.g. WebGazer) can feed the same pipeline later.
const label = (el) => {
  if (!el) return "";
  return (el.getAttribute?.("aria-label") || el.labels?.[0]?.textContent || el.name || el.id || el.placeholder || el.tagName || "").trim().slice(0, 60);
};

export function startFrictionDetector(onFriction, { dwellMs = 20000, cooldownMs = 30000 } = {}) {
  let lastFire = 0;
  const fire = (e) => {
    const now = Date.now();
    if (now - lastFire < cooldownMs) return;
    lastFire = now; onFriction({ ...e, at: now, url: location.href });
  };
  const clicks = []; const edits = new Map(); let lastActive = Date.now();
  let lastDir = 0, lastX = 0, reversals = []; let lastErrCount = 0;
  const touch = () => { lastActive = Date.now(); };

  const onClick = (e) => {
    touch();
    const now = Date.now();
    clicks.push({ t: now, x: e.clientX, y: e.clientY });
    while (clicks.length && now - clicks[0].t > 1200) clicks.shift();
    if (clicks.length >= 4 && clicks.every((c) => Math.hypot(c.x - e.clientX, c.y - e.clientY) < 40))
      fire({ kind: "rage-click", detail: "Clicked the same spot repeatedly", field: label(e.target) });
  };
  const onInput = (e) => {
    touch();
    const k = label(e.target); const n = (edits.get(k) || 0) + 1; edits.set(k, n);
    if (n === 25) fire({ kind: "re-entry", detail: `Retyped "${k}" many times`, field: k });
  };
  const onMove = (e) => {
    touch();
    const dir = Math.sign(e.clientX - lastX); const now = Date.now();
    if (dir && dir !== lastDir && Math.abs(e.clientX - lastX) > 15) {
      reversals.push(now); lastDir = dir;
      reversals = reversals.filter((t) => now - t < 1500);
      if (reversals.length >= 8) fire({ kind: "erratic-cursor", detail: "Cursor moving back and forth" });
    }
    lastX = e.clientX;
  };
  const tick = setInterval(() => {
    const errs = document.querySelectorAll('[aria-invalid="true"], input:user-invalid, .error, [role="alert"]').length;
    if (errs > lastErrCount && errs >= 1) fire({ kind: "validation-error", detail: "Form shows an error", field: label(document.activeElement) });
    lastErrCount = errs;
    const ae = document.activeElement;
    const inForm = ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName);
    if (inForm && Date.now() - lastActive > dwellMs)
      fire({ kind: "dwell", detail: `Paused ${Math.round((Date.now() - lastActive) / 1000)}s on a field`, field: label(ae) });
  }, 1000);

  const opts = { capture: true, passive: true };
  document.addEventListener("click", onClick, opts);
  document.addEventListener("input", onInput, opts);
  document.addEventListener("mousemove", onMove, opts);
  document.addEventListener("keydown", touch, opts);
  document.addEventListener("scroll", touch, opts);
  return () => {
    clearInterval(tick);
    document.removeEventListener("click", onClick, opts);
    document.removeEventListener("input", onInput, opts);
    document.removeEventListener("mousemove", onMove, opts);
    document.removeEventListener("keydown", touch, opts);
    document.removeEventListener("scroll", touch, opts);
  };
}
