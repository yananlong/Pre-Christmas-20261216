import { useRef, useState } from "react";
import { Grid, Cell, useDwellEngine } from "glance-ui";
import { Section } from "../App.jsx";
import { useMouseInput } from "../surfaces.jsx";

/*
 * Gesture grammar, live. Mouse stands in for the eyes:
 *   hover = look, click = long blink (choose), double-click = double blink (command).
 * Dwell is off here (dwell={false}), so resting the pointer never chooses anything.
 */

const LABELS = ["Back", "Yes", "Thanks", "Prev", "Centre", "Next", "Ask", "Hide", "Tell"];
const COMMANDS = {
  3: "prev", 5: "next", 6: "Ask", 7: "Hide", 8: "Tell",
};

/** Small wrapper around the gesture loop: rootRef keeps hit-testing inside the box, dwell off. */
function DwellEngine({ input, rootRef, engineRef }) {
  const engine = useDwellEngine(input, { dwell: false, rootRef });
  engineRef.current = engine; // lightRef is a stable ref object, safe to hand out during render
  return null;
}

function GestureDemo() {
  const input = useMouseInput();
  const rootRef = useRef(null);
  const engineRef = useRef(null);
  const [log, setLog] = useState([]);
  const note = (line) => setLog((l) => [line, ...l].slice(0, 8));

  return (
    <div className="gesture">
      <div className="gesture-box" ref={rootRef}>
        <DwellEngine input={input} rootRef={rootRef} engineRef={engineRef} />
        <Grid n={3} label="Gesture grammar demo">
          {LABELS.map((label, i) => (
            <Cell key={i} n={3} cell={String(i)}
              onSelect={() => note(`choose: ${label}`)}
              command={COMMANDS[i] ? { label: COMMANDS[i], run: () => note(`command: ${COMMANDS[i]}`) } : undefined}>
              <span className="lbl">{label}</span>
            </Cell>
          ))}
        </Grid>
        <div ref={engineRef.current?.lightRef} className="light" aria-hidden="true" />
      </div>
      <div className="gesture-log">
        <h4>Log</h4>
        {log.length === 0 ? <p className="dim">Nothing yet — look, click or double-click the grid.</p>
          : <ol>{log.map((l, i) => <li key={`${l}-${i}`}>{l}</li>)}</ol>}
      </div>
    </div>
  );
}

export function Gesture() {
  const code = `const engine = useDwellEngine(input, { dwell: false, rootRef }); // rootRef = the grid's box

<Grid n={3}>
  <Cell n={3} cell="3" command={{ label: "prev", run: prev }} onSelect={choose}>Prev</Cell>
  <Cell n={3} cell="5" command={{ label: "next", run: next }} onSelect={choose}>Next</Cell>
  <Cell n={3} cell="6" command={{ label: "Ask", run: ask }} onSelect={choose}>Ask</Cell>
  <Cell n={3} cell="7" command={{ label: "Hide", run: hide }} onSelect={choose}>Hide</Cell>
  <Cell n={3} cell="8" command={{ label: "Tell", run: tell }} onSelect={choose}>Tell</Cell>
</Grid>

// input.current = { mode: "mouse", getPoint: () => pointer }`;
  return (
    <Section id="gesture" title="Gesture grammar" code={code}
      blurb="Every surface reads the same three gestures — a screen never reads raw gaze. In this demo the mouse stands in: hover = look, click = long blink, double-click = double blink.">
      <p className="note">Hover only highlights (data-look) — it never acts. Click chooses (the log shows “choose: …”); double-click runs the •• command (“command: …”). Dwell is off here, so resting the pointer on a cell does nothing.</p>
      <GestureDemo />
    </Section>
  );
}
