import { useEffect, useRef, useState } from "react";
import { FAMILIES, Grid, Cell } from "glance-ui";
import { contrastRatio } from "../contrast.js";
import { Section } from "../App.jsx";

// The token list lives in glance.css (:root, :host); the values below are read live from the page.
const COLOUR_TOKENS = ["--paper", "--paper-2", "--ink", "--ink-2", "--rule", "--rule-strong", "--bad"];
const VALENCE_TOKENS = [
  ["--pos", "--pos-strong", "top row · positive", "↑"],
  ["--neu", "--neu-strong", "middle row · neutral", "–"],
  ["--neg", "--neg-strong", "bottom row · negative", "↓"],
];
const tokenValue = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function Swatches() {
  return (
    <div className="tok-swatches">
      {COLOUR_TOKENS.map((name) => (
        <figure key={name} className="tok-swatch">
          <i style={{ background: `var(${name})` }} />
          <figcaption>
            <b>{name}</b>
            <code>{tokenValue(name)}</code>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function Valence() {
  const ink = tokenValue("--ink");
  return (
    <div className="tok-swatches">
      {VALENCE_TOKENS.map(([wash, strong, meaning, mark]) => {
        const wHex = tokenValue(wash), sHex = tokenValue(strong);
        return (
          <figure key={wash} className="tok-swatch">
            <i style={{ background: `var(${wash})` }} />
            <i className="strong" style={{ background: `var(${strong})` }} />
            <figcaption>
              <b>{mark} {meaning}</b>
              <code>{wash} {wHex} · {strong} {sHex}</code>
              <code>ink on wash {contrastRatio(wHex, ink).toFixed(2)}:1 · ink on looked-at {contrastRatio(sHex, ink).toFixed(2)}:1</code>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

function Feelings() {
  return (
    <div className="families">
      {FAMILIES.map((f) => (
        <div key={f.id} className="family">
          <h4>{f.id} <span>base {f.base} · light {f.light}</span></h4>
          <ul>
            {f.words.map((w) => {
              const ratio = contrastRatio(w.color, w.text);
              return (
                <li key={w.word}>
                  <span className="feel-chip" style={{ background: w.color, color: w.text }}>{w.word}</span>
                  <span className="feel-meta">
                    <code>{w.color}</code> on <code>{w.text}</code> — contrast {ratio.toFixed(2)}:1 {ratio >= 4.5 ? "(AA)" : "(below AA)"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

const TYPE_SCALE = [
  ["Inclusive Sans", "400 / 500", "the only font, weights 400 and 500"],
  ["3 × 3 labels", "30–50 px", "cell labels on a 3 × 3 grid"],
  ["2 × 2 labels", "40–68 px", "cell labels on a 2 × 2 grid"],
  ["Command tabs", "19 px in a 44 px tab", "the •• tab label"],
];

// Gap and radius differ between a default grid and a 3 × 3 (.grid.g3, also the overlay): read both live.
const px = (v) => parseInt(v, 10) || 0;
function useGapRadius() {
  const probeRef = useRef(null);
  const [vals, setVals] = useState(null);
  useEffect(() => {
    const g3 = probeRef.current ? getComputedStyle(probeRef.current) : null;
    setVals({
      gap: [px(tokenValue("--gap")), g3 ? px(g3.getPropertyValue("--gap")) : px(tokenValue("--gap"))],
      radius: [px(tokenValue("--radius")), g3 ? px(g3.getPropertyValue("--radius")) : px(tokenValue("--radius"))],
    });
  }, []);
  return { probeRef, vals };
}

function Motion() {
  const [wave, setWave] = useState(0);
  return (
    <div className="motion">
      <div className="motion-row">
        <span className="tok-label">--spring</span>
        <code>{tokenValue("--spring")}</code>
        <span className="tok-label">--ease-out</span>
        <code>{tokenValue("--ease-out")}</code>
        <button type="button" className="replay" onClick={() => setWave((n) => n + 1)}>Replay entrance</button>
      </div>
      <div className="motion-box">
        <Grid key={wave} n={3} label="Entrance wave">
          {Array.from({ length: 9 }, (_, i) => <Cell key={i} n={3} cell={String(i)} onSelect={() => {}}><span className="lbl">{i}</span></Cell>)}
        </Grid>
      </div>
    </div>
  );
}

export function Tokens() {
  const { probeRef, vals } = useGapRadius();
  const gaps = vals ? [["grid --gap (default)", vals.gap[0]], ["3 × 3 / overlay --gap (.grid.g3)", vals.gap[1]]] : [];
  const radii = vals ? [["--radius (default)", vals.radius[0]], ["--radius (3 × 3 / overlay)", vals.radius[1]]] : [];
  const code = `<Grid n={3}>
  <Cell n={3} cell="0" onSelect={choose} command={{ label: "Hide", run: hide }}>
    <span className="lbl">Back</span>
  </Cell>
</Grid>

/* tokens come from glance.css (:root, :host) */
--paper: ${tokenValue("--paper")};  --ink: ${tokenValue("--ink")};
--radius: ${tokenValue("--radius")};  --gap: ${tokenValue("--gap")};
--spring: ${tokenValue("--spring")};`;
  return (
    <Section id="tokens" title="Tokens" code={code}
      blurb="Use the tokens for every colour, size and movement — never invent new ones.">
      <div className="grid g3" ref={probeRef} style={{ display: "none" }} aria-hidden="true" />
      <h3>Colour</h3>
      <Swatches />
      <h3>Valence — answer-board rows (glance.css)</h3>
      <p className="note">Each row of an answer board is coloured by meaning, from the mood model's pleasant ↔ unpleasant axis. Pale wash at rest, the -strong shade when looked at. WCAG contrast of ink on each shade is computed live.</p>
      <Valence />
      <h3>The 12 feeling colours, by family (feelings.js)</h3>
      <p className="note">Hue is the quadrant of the mood model, depth is intensity. Text colour and WCAG contrast are computed live.</p>
      <Feelings />
      <h3>Type</h3>
      <table className="scale">
        <tbody>
          {TYPE_SCALE.map(([a, b, c]) => (
            <tr key={a}><td>{a}</td><td><b>{b}</b></td><td>{c}</td></tr>
          ))}
        </tbody>
      </table>
      <h3>Gaps</h3>
      <div className="gaps">
        {gaps.map(([label, px]) => (
          <div key={label} className="gap-demo"><i style={{ width: px }} /><span>{label} · {px}px</span></div>
        ))}
      </div>
      <h3>Radius</h3>
      <div className="gaps">
        {radii.map(([label, px]) => (
          <div key={label} className="gap-demo"><i className="radius-demo" style={{ borderRadius: px }} /><span>{label} · {px}px</span></div>
        ))}
      </div>
      <h3>Motion</h3>
      <Motion />
    </Section>
  );
}
