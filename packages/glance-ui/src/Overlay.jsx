import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { useDwellEngine } from "./dwell.jsx";
import { Grid, Cell, Panel } from "./Grid.jsx";
import { BANKS, COMMAND_CELLS, tileOf } from "./banks.js";

/*
 * Overlay — the 3 × 3 answer board that floats over the website the assistant is working on (PR #9,
 * redrawn in the Glance language). Everything lives inside the 3 × 3 grid: eight answers around a centre cell
 * that holds the context (mode · bank, the question, or what you just said). The centre is not a target, so it
 * is a safe place to rest your eyes. The page behind is blurred; tiles are solid, coloured by row meaning.
 *
 *   <Overlay ref={ui} input={inputRef} question={q} onSay={fn} />
 *   ui.current.select()   long blink   → choose the answer you're looking at
 *   ui.current.command()  double blink → run the •• command on the cell you're looking at
 *   ui.current.ask() / show() / hide() / toggle()
 *
 * Dwell is OFF here by default: you are reading the page behind, so looking must never act.
 */

const Mark = ({ tone }) => (
  <svg className="ov-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {tone === "up" && <path d="M6 15l6-6 6 6" />}
    {tone === "level" && <path d="M6 12h12" />}
    {tone === "down" && <path d="M6 9l6 6 6-6" />}
  </svg>
);
const Chevron = ({ dir }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={dir === "left" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
  </svg>
);

export const Overlay = forwardRef(function Overlay(
  { input, banks = BANKS, question, onSay, startHidden = false, initialBank = 0, dwell = false }, ref,
) {
  const rootRef = useRef(null);
  const engine = useDwellEngine(input, { dwell, rootRef });
  const [bank, setBank] = useState(initialBank);
  const [hidden, setHidden] = useState(startHidden);
  const [said, setSaid] = useState(null);
  const lastTell = useRef(banks.findIndex((b) => b.mode === "tell"));

  const go = (i) => { const n = (i + banks.length) % banks.length; if (banks[n].mode === "tell") lastTell.current = n; setBank(n); };
  const ask = () => { setHidden(false); go(banks.findIndex((b) => b.mode === "ask")); };
  const tell = () => { setHidden(false); go(lastTell.current); };
  const show = () => setHidden(false), hide = () => setHidden(true);
  useImperativeHandle(ref, () => ({
    select: engine.selectCurrent, command: engine.commandCurrent,
    ask, tell, show, hide, toggle: () => setHidden((h) => !h),
  }), []);

  const B = banks[bank];
  const prev = banks[(bank - 1 + banks.length) % banks.length], next = banks[(bank + 1) % banks.length];
  const commands = {
    [COMMAND_CELLS.prev]: { label: prev.name, icon: <Chevron dir="left" />, run: () => go(bank - 1) },
    [COMMAND_CELLS.next]: { label: next.name, icon: <Chevron dir="right" />, run: () => go(bank + 1) },
    [COMMAND_CELLS.ask]: { label: "Ask", run: ask },
    [COMMAND_CELLS.hide]: { label: "Hide", run: hide },
    [COMMAND_CELLS.tell]: { label: "Tell", run: tell },
  };
  const say = (t) => { setSaid(t.label); onSay?.({ bank: B.id, mode: B.mode, label: t.label }); };
  // "You said …" shows for 2.5 s, then the centre returns to the question. Changing bank clears it at once.
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(null), 2500); return () => clearTimeout(t); }, [said]);
  useEffect(() => setSaid(null), [bank]);

  return (
    <div ref={rootRef} className={`glance-overlay ${hidden ? "is-hidden" : ""}`}>
      {hidden ? (
        // Only the Show tab is left, in the cell you look at to bring the board back.
        <div className="grid g3 ov-ghost" data-grid="3" style={{ "--n": 3 }}>
          <Cell n={3} cell={String(COMMAND_CELLS.hide)} className="ov-show" onSelect={show} command={{ label: "Show", run: show }} />
        </div>
      ) : (
          <div className="ov-board" key={B.id}>
            <Grid n={3} label={B.name}>
              <Panel n={3} cell="4" className="ov-status">
                <span className="ov-kicker">{B.mode === "ask" ? "Asking" : "Telling"}<i />{B.name}</span>
                {said
                  ? <span className="ov-said" key={said}>You said <b>{said}</b></span>
                  : <span className="ov-question">{question ?? ""}</span>}
              </Panel>
              {B.tiles.map((raw, i) => {
                if (raw == null) return null; // the centre cell is the context panel
                const t = tileOf(raw, i);
                return (
                  <Cell key={i} n={3} cell={String(i)} className={`ov-tile ${t.tone}`}
                    onSelect={() => say(t)} command={commands[i]}>
                    <span className="ov-label"><Mark tone={t.tone} /><span className="ov-text">{t.label}</span></span>
                  </Cell>
                );
              })}
            </Grid>
          </div>
      )}
      <div ref={engine.lightRef} className="light" aria-hidden="true" />
    </div>
  );
});

