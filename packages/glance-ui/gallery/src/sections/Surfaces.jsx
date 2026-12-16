import { useEffect, useRef, useState } from "react";
import { Section } from "../App.jsx";

/*
 * The two surfaces, live in iframes: the same gallery app with ?surface=glance / ?surface=overlay.
 * Each iframe is 1100 × 690, scaled down to fit the column. Both use mouse input.
 */

const W = 1100, H = 690;

function ScaledFrame({ src, title }) {
  const wrapRef = useRef(null);
  const [scale, setScale] = useState(0.5);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / W)));
    ro.observe(el);
    setScale(Math.min(1, el.clientWidth / W));
    return () => ro.disconnect();
  }, []);
  return (
    <figure className="frame-fig">
      <div ref={wrapRef} className="frame-wrap" style={{ height: Math.round(H * scale) }}>
        <iframe src={src} title={title} width={W} height={H}
          style={{ transform: `scale(${scale})`, width: W, height: H }} />
      </div>
      <figcaption>{title} — <code>{src}</code></figcaption>
    </figure>
  );
}

export function Surfaces() {
  const code = `// the same app, full-window:
//   /?surface=glance   → <GlanceUI grid={3} input={mouseInput} agent={createMockAgent()} />
//   /?surface=overlay  → <Overlay input={mouseInput} question="…" /> over a stand-in page
<iframe src="/?surface=glance" width={1100} height={690} />
<iframe src="/?surface=overlay" width={1100} height={690} />`;
  return (
    <Section id="surfaces" title="Surfaces" code={code}
      blurb="One design system, two surfaces: the full-screen Ask/Tell app and the 3 × 3 answer board over a website. Both run here with the mouse.">
      <div className="frames">
        <ScaledFrame src="/?surface=glance" title="GlanceUI — full-screen Ask/Tell (?surface=glance)" />
        <ScaledFrame src="/?surface=overlay" title="Overlay — answer board over a page (?surface=overlay)" />
      </div>
    </Section>
  );
}
