import { useLayoutEffect, useRef } from "react";
import { useOverlay } from "../store.js";

const pct = (v) => `${v * 100}%`;

// Calibration: the page dims, a black dot moves to each target, and an optional caption explains the step.
// "trace" and "travel" glide the dot from target to info.to; "trace" also draws a dotted guide line.
export function Calibration() {
  const c = useOverlay((s) => s.calibration);
  const dot = useRef(null);
  const glide = (c.phase === "trace" || c.phase === "travel") && c.info?.to;

  // The dot is moved by hand rather than by render, because the glide needs a reflow between
  // placing it at the start and letting it travel.
  useLayoutEffect(() => {
    const el = dot.current;
    if (!el || !c.target) return;
    const place = (p, ms, ease) => {
      el.style.transition = ms ? `left ${ms}ms ${ease},top ${ms}ms ${ease}` : "none";
      el.style.left = pct(p.x); el.style.top = pct(p.y);
    };
    if (glide) {
      place(c.target, 0);
      void el.offsetWidth;
      place(c.info.to, c.info.ms || 450, c.phase === "trace" ? "linear" : "cubic-bezier(.4,0,.2,1)");
    } else place(c.target, 250, "ease-out");
    // Keyed on the move itself: a new caption makes a new calibration object but must not restart the glide.
  }, [c.target, c.phase, c.info, glide]); // eslint-disable-line

  return (
    <>
      {c.active && <div className="layer dim" />}
      {c.target && glide && c.phase === "trace" && (
        <svg className="route">
          <line x1={pct(c.target.x)} y1={pct(c.target.y)} x2={pct(c.info.to.x)} y2={pct(c.info.to.y)} />
        </svg>
      )}
      {c.target && <div ref={dot} className="cal-dot" />}
      {c.caption && <div key={c.caption} className="caption surface">{c.caption}</div>}
    </>
  );
}
