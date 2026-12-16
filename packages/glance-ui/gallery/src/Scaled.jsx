import { useEffect, useRef, useState } from "react";

/*
 * Renders children at a fixed stage size (e.g. 900 × 560, a real screen), scaled down to fit the
 * column — the same trick the Surfaces section uses for its 1100 × 690 iframes.
 */
export function ScaledStage({ w = 900, h = 420, children }) {
  const ref = useRef(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / w)));
    ro.observe(el);
    setScale(Math.min(1, el.clientWidth / w));
    return () => ro.disconnect();
  }, [w]);
  return (
    <div ref={ref} className="stage-wrap" style={{ height: Math.round(h * scale) }}>
      <div className="stage" style={{ width: w, height: h, transform: `scale(${scale})` }}>{children}</div>
    </div>
  );
}
