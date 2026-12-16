import { Grid, Cell, Panel, Back, Option, Primary, CommandTab, Icon } from "eyenav-ui";
import { Section } from "../App.jsx";
import { ScaledStage } from "../Scaled.jsx";

/*
 * Every component, live. Each example is rendered at a real screen size and scaled to fit its box,
 * so the proportions you see are the proportions on the app's screen. Click a target to choose it;
 * double-click one with a •• tab to run its command.
 */

const noop = () => {};

function Demo({ title, code, w = 800, h = 400, children }) {
  return (
    <figure className="demo">
      <div className="demo-box">
        <ScaledStage w={w} h={h}>{children}</ScaledStage>
      </div>
      <figcaption><b>{title}</b><pre className="code">{code}</pre></figcaption>
    </figure>
  );
}

export function Components() {
  const code = `<Grid n={3}>
  <Back n={3} onSelect={goBack} />
  <Option n={3} cell="1" label="Track order" detail="KH-48213" onSelect={choose} />
  <Option n={3} cell="2" label="Start a return" onSelect={choose} command={{ label: "Ask", run: ask }} />
  <Primary n={3} cell="6 7 8" onSelect={doIt}>Do it</Primary>
  <Panel n={3} cell="4">The assistant is reading the page…</Panel>
</Grid>`;
  return (
    <Section id="components" title="Components" code={code}
      blurb="Compose screens from these pieces and pass data — one screen is one Grid, everything in whole cells.">
      <div className="demos">
        <Demo title="Grid n={2}" code={`<Grid n={2}>
  <Cell n={2} cell="0" onSelect={a}>A</Cell>
  <Cell n={2} cell="1" onSelect={b}>B</Cell>
  <Cell n={2} cell="2" onSelect={c}>C</Cell>
  <Cell n={2} cell="3" onSelect={d}>D</Cell>
</Grid>`}>
          <Grid n={2} label="Grid 2">
            {["0", "1", "2", "3"].map((c) => <Cell key={c} n={2} cell={c} onSelect={noop}><span className="lbl">{c}</span></Cell>)}
          </Grid>
        </Demo>

        <Demo title="Grid n={3}" code={`<Grid n={3}>… nine Cells …</Grid>`}>
          <Grid n={3} label="Grid 3">
            {Array.from({ length: 9 }, (_, i) => <Cell key={i} n={3} cell={String(i)} onSelect={noop}><span className="lbl">{i}</span></Cell>)}
          </Grid>
        </Demo>

        <Demo title="Cell" code={`<Cell n={3} cell="4" onSelect={choose}>Centre</Cell>`}>
          <Grid n={3} label="Cell">
            <Cell n={3} cell="4" onSelect={noop}><span className="lbl">Centre</span></Cell>
          </Grid>
        </Demo>

        <Demo title="Panel" code={`<Panel n={3} cell="0 1 2 3">A message — gaze resting here never acts.</Panel>
<Cell n={3} cell="4" onSelect={choose}>Centre</Cell>`}>
          <Grid n={3} label="Panel">
            <Panel n={3} cell="0 1 2 3"><p className="demo-panel-text">A message. Panels are not targets: a resting gaze never acts on them.</p></Panel>
            <Cell n={3} cell="4" onSelect={noop}><span className="lbl">Centre</span></Cell>
          </Grid>
        </Demo>

        <Demo title="Back" h={300} code={`<Back n={3} onSelect={goBack} />   // cell 0`}>
          <Grid n={3} label="Back">
            <Back n={3} onSelect={noop} />
            <Cell n={3} cell="4" onSelect={noop}><span className="lbl">Back lives in cell 0</span></Cell>
          </Grid>
        </Demo>

        <Demo title="Back stop" h={300} code={`<Back n={3} stop onSelect={stop} />   // Stop, while the agent works`}>
          <Grid n={3} label="Back stop">
            <Back n={3} stop onSelect={noop} />
            <Cell n={3} cell="4" onSelect={noop}><span className="lbl">Stop while working</span></Cell>
          </Grid>
        </Demo>

        <Demo title="Option" w={900} h={560} code={`<Option n={3} cell="1" label="Track order" onSelect={choose} />
<Option n={3} cell="2" label="Start a return" detail="Table lamp" onSelect={choose} />
<Option n={3} cell="3" label="Refund" detail="KH-48213" onSelect={choose}
        command={{ label: "Ask", run: ask }} />`}>
          <Grid n={3} label="Option">
            <Option n={3} cell="1" label="Track order" onSelect={noop} />
            <Option n={3} cell="2" label="Start a return" detail="Table lamp" onSelect={noop} />
            <Option n={3} cell="3" label="Refund" detail="KH-48213" onSelect={noop} command={{ label: "Ask", run: noop }} />
          </Grid>
        </Demo>

        <Demo title="Primary" code={`<Primary n={3} cell="6 7 8" onSelect={doIt}>Do it</Primary>`}>
          <Grid n={3} label="Primary">
            <Cell n={3} cell="0" onSelect={noop}><span className="lbl">0</span></Cell>
            <Primary n={3} cell="6 7 8" onSelect={noop}>Do it</Primary>
          </Grid>
        </Demo>

        <Demo title="CommandTab" h={380} code={`<Cell n={3} cell="7" command={{ label: "Hide", run: hide }} onSelect={choose}>Hide</Cell>
// or directly:
<CommandTab command={{ label: "Show", icon }} />`}>
          <div style={{ display: "grid", gridTemplateRows: "1fr 76px", gap: 12, height: "100%" }}>
            <Grid n={3} label="CommandTab">
              <Cell n={3} cell="7" onSelect={noop} command={{ label: "Hide", run: noop }}><span className="lbl">Hide</span></Cell>
            </Grid>
            <div className="cmd-raw"><CommandTab command={{ label: "Show", icon: Icon.check }} /></div>
          </div>
        </Demo>
      </div>
    </Section>
  );
}
