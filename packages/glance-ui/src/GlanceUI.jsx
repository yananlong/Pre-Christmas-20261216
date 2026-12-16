import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { FAMILIES, familyOf } from "./feelings.js";
import { useDwellEngine } from "./dwell.jsx";
import { Grid, Cell, Panel, Back, Option, Primary, Icon } from "./Grid.jsx";

/*
 * GlanceUI — the whole Ask / Tell flow, with no dependency on any eye tracker or backend.
 *
 *   <GlanceUI ref={ui} grid={2|3} input={inputRef} agent={agent} onEvent={fn} headerRight={node} />
 *
 *   input   ref whose .current = { mode, getPoint, getQuadrant?, getBlink? }   (see dwell.jsx)
 *   agent   { suggest, draft, run }                                             (see agent.js)
 *   grid    size of LIST screens (Ask actions, Tell topics). Decision screens are always 2 × 2.
 *   ref     { select() — call on a long blink; home() — back to Ask / Tell }
 *   onEvent ({ type: "screen", screen }) and ({ type: "select", screen, choice, ms }) for logging.
 *
 * Screens:  home → ask → confirm → run → done
 *                → tell → review ⇄ tone → shade
 *                                → run → done
 */

const FEEL_DWELL = 1500; // feelings get a little longer: a wrong one changes what is said
const HOME = { screen: "home" };

export const GlanceUI = forwardRef(function GlanceUI({ grid = 2, input, agent, onEvent, headerRight, initial }, ref) {
  const engine = useDwellEngine(input);
  const [st, setSt] = useState(initial ?? HOME);
  const go = (patch) => setSt((s) => ({ ...s, ...patch }));
  const home = () => setSt(HOME);
  useImperativeHandle(ref, () => ({ select: engine.selectCurrent, command: engine.commandCurrent, home }), []);

  const enteredAt = useRef(performance.now());
  useEffect(() => { enteredAt.current = performance.now(); onEvent?.({ type: "screen", screen: st.screen }); }, [st.screen]);
  const pick = (choice, fn) => () => {
    onEvent?.({ type: "select", screen: st.screen, choice, ms: Math.round(performance.now() - enteredAt.current) });
    fn();
  };

  // ---- agent: suggestions for list screens --------------------------------------------------
  const slots = grid * grid - 1; // cell 0 is Back
  const [list, setList] = useState(null);
  useEffect(() => {
    const kind = st.screen === "ask" ? "actions" : st.screen === "tell" ? "topics" : null;
    if (!kind) return;
    let live = true;
    setList(null);
    agent.suggest(kind, { limit: slots }).then((l) => live && setList(l.slice(0, slots)));
    return () => { live = false; };
  }, [st.screen, slots, agent]);

  // ---- agent: the draft (re-written when the topic or feeling changes) ---------------------
  const [draft, setDraft] = useState(null);
  useEffect(() => {
    if (!st.topic) { setDraft(null); return; }
    let live = true;
    agent.draft({ topicId: st.topic.id, feeling: st.feeling?.word ?? null }).then((d) => live && setDraft(d));
    return () => { live = false; };
  }, [st.topic?.id, st.feeling?.word, agent]);

  // ---- agent: doing it (Stop aborts) -----------------------------------------------------------
  const [steps, setSteps] = useState([]);
  useEffect(() => {
    if (st.screen !== "run") return;
    const ac = new AbortController();
    setSteps([]);
    agent.run(st.task, { onStep: setSteps, signal: ac.signal }).then((r) => {
      if (!ac.signal.aborted && r.ok) setTimeout(() => setSt((s) => (s.screen === "run" ? { ...s, screen: "done" } : s)), 600);
    });
    return () => ac.abort();
  }, [st.screen]);

  // ---- read the draft aloud on review ----------------------------------------------------------
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    if (st.screen !== "review" || !draft || !("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(draft.text);
    u.rate = 0.95;
    u.onstart = () => setSpeaking(true);
    u.onend = u.onerror = () => setSpeaking(false);
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
    return () => { speechSynthesis.cancel(); setSpeaking(false); };
  }, [st.screen, draft?.text]);

  const feeling = st.feeling ?? null;
  const Draft = ({ d }) => (d ? <>{d.before}{d.word && <mark key={d.word} style={{ background: feeling?.color, color: feeling?.text }}>{d.word}</mark>}{d.after}</> : "…");

  // ---- screens -------------------------------------------------------------------------------------
  // Render helpers are called as functions (not <Components/>) so targets keep their DOM node across
  // re-renders and dwell progress isn't reset.
  let body = null, crumbs = [];
  const s = st.screen;

  if (s === "home") {
    body = (
      <Grid n={2} label="Ask or tell">
        <Cell n={2} cell="0 2" className="big" onSelect={pick("ask", () => go({ screen: "ask" }))}>
          <span className="big-label">Ask</span><span className="big-sub">Get something done</span>
        </Cell>
        <Cell n={2} cell="1 3" className="big" onSelect={pick("tell", () => go({ screen: "tell" }))}>
          <span className="big-label">Tell</span><span className="big-sub">Say something</span>
        </Cell>
      </Grid>
    );
  }

  if (s === "ask" || s === "tell") {
    crumbs = [s === "ask" ? "Ask" : "Tell"];
    body = (
      <Grid n={grid} label={s === "ask" ? "What should Agent do?" : "What is it about?"}>
        <Back n={grid} onSelect={pick("back", home)} />
        {Array.from({ length: slots }, (_, i) => {
          const cell = String(i + 1), it = list?.[i];
          if (!list) return <Panel key={i} n={grid} cell={cell} className="loading">{i === 0 && "Reading the page…"}</Panel>;
          if (!it) return null;
          const choose = s === "ask"
            ? () => go({ screen: "confirm", item: it })
            : () => go({ screen: "review", topic: it, feeling: null });
          // Same double-blink cells as the overlay: bottom-left = Ask, bottom-right = Tell (3 × 3 only).
          const cmd = grid === 3 && i + 1 === 6 ? { label: "Ask", run: pick("•• ask", () => go({ screen: "ask" })) }
            : grid === 3 && i + 1 === 8 ? { label: "Tell", run: pick("•• tell", () => go({ screen: "tell" })) } : undefined;
          return <Option key={it.id} n={grid} cell={cell} label={it.label} detail={it.detail} onSelect={pick(it.label, choose)} command={cmd} />;
        })}
      </Grid>
    );
  }

  if (s === "confirm" && st.item) {
    crumbs = ["Ask", st.item.label];
    body = (
      <Grid n={2} label="Confirm">
        <Back n={2} onSelect={pick("back", () => go({ screen: "ask" }))} />
        <Panel n={2} cell="1" className="summary">
          <p className="kicker">Agent will</p><h2>{st.item.label}</h2>{st.item.detail && <p>{st.item.detail}</p>}
        </Panel>
        <Primary n={2} cell="2 3" onSelect={pick("do it", () => go({ screen: "run", task: { kind: "action", item: st.item }, from: "confirm" }))}>Do it</Primary>
      </Grid>
    );
  }

  if (s === "run" && st.task) {
    const sending = st.task.kind === "send";
    crumbs = sending ? ["Tell", st.topic?.label, "Sending"] : ["Ask", st.task.item.label];
    body = (
      <Grid n={2} label="Agent is working">
        <Back n={2} stop onSelect={pick("stop", () => go({ screen: st.from }))} />
        <Panel n={2} cell="1 3" className="steps-panel">
          <ol className="steps">
            {steps.map((x, i) => <li key={i} className={x.state}><i aria-hidden="true">{x.state === "done" && Icon.check}</i>{x.label}</li>)}
          </ol>
        </Panel>
        <Panel n={2} cell="2" className="summary">
          <p className="kicker">Agent is</p><h2>{sending ? "Sending your message" : st.task.item.label}</h2>
        </Panel>
      </Grid>
    );
  }

  if (s === "review" && st.topic) {
    crumbs = ["Tell", st.topic.label];
    body = (
      <Grid n={2} label="Review your message">
        <Back n={2} onSelect={pick("back", () => go({ screen: "tell" }))} />
        <Panel n={2} cell="1" className="msg">
          <p className="text" key={draft ? "d" : "wait"}><Draft d={draft} /></p>
          <div className={`wave ${speaking ? "on" : ""}`} aria-hidden="true"><i /><i /><i /><i /><i /></div>
        </Panel>
        <Cell n={2} cell="2" className={`feel-btn ${feeling ? "has" : ""}`} style={feeling ? { background: feeling.color, color: feeling.text } : undefined}
          onSelect={pick("feeling", () => go({ screen: "tone" }))}>
          <span className="lbl">
            {!feeling && <span className="swatch" aria-hidden="true">{FAMILIES.map((f) => <i key={f.id} style={{ background: f.base }} />)}</span>}
            {feeling ? feeling.word : "Add feeling"}
          </span>
        </Cell>
        <Primary n={2} cell="3" onSelect={pick("send", () => draft && go({ screen: "run", task: { kind: "send", text: draft.text }, from: "review" }))}>Send</Primary>
      </Grid>
    );
  }

  // The feeling map: the four families of the mood model on the four quadrants. No Back here —
  // every family leads to a screen whose Back returns to the message.
  if (s === "tone") {
    crumbs = ["Tell", st.topic?.label, "Feeling"];
    const current = feeling ? familyOf(feeling.word)?.id : null;
    body = (
      <Grid n={2} label="Feeling">
        {FAMILIES.map((f) => (
          <Cell key={f.id} n={2} cell={String(f.q)} dwell={FEEL_DWELL} className={`fam q${f.q} ${current === f.id ? "current" : ""}`}
            style={{ "--c": f.base, "--l": f.light }} aria-label={f.words.map((w) => w.word).join(", ")}
            onSelect={pick(f.id, () => go({ screen: "shade", family: f }))}>
            <ul className="fam-words">{f.words.map((w) => <li key={w.word}><i style={{ background: w.color }} />{w.word}</li>)}</ul>
          </Cell>
        ))}
      </Grid>
    );
  }

  if (s === "shade" && st.family) {
    crumbs = ["Tell", st.topic?.label, "Feeling"];
    body = (
      <Grid n={2} label="How strong?">
        <Back n={2} onSelect={pick("back", () => go({ screen: "review" }))} />
        {st.family.words.map((w, i) => (
          <Cell key={w.word} n={2} cell={String(i + 1)} dwell={FEEL_DWELL} className="word" style={{ background: w.color, color: w.text }}
            onSelect={pick(w.word, () => go({ screen: "review", feeling: w }))}>
            <span className="word-label">{w.word}</span>
          </Cell>
        ))}
      </Grid>
    );
  }

  if (s === "done") {
    const sent = st.task?.kind === "send";
    body = (
      <Grid n={2} label="Done">
        <Panel n={2} cell="0 1" className="done-top">
          <div className="done-msg"><span className="tick">{Icon.check}</span>{sent ? "Sent" : "Done"}</div>
          <p className="text small">{sent ? <Draft d={draft} /> : [st.task?.item?.label, st.task?.item?.detail].filter(Boolean).join(" · ")}</p>
        </Panel>
        <Primary n={2} cell="2 3" icon={Icon.home} onSelect={pick("home", home)}>Home</Primary>
      </Grid>
    );
  }

  return (
    <div className="glance">
      <header className="head">
        <div className="head-left">
          <div className="brand"><span className="eye" />Wink Wink, Nudge Nudge</div>
          {crumbs.filter(Boolean).length > 0 && <nav className="crumbs" aria-label="Where you are">{crumbs.filter(Boolean).map((c, i) => <span key={`${i}-${c}`}>{c}</span>)}</nav>}
        </div>
        {headerRight}
      </header>
      <main className="body" key={s === "shade" ? `shade-${st.family?.id}` : s}>{body}</main>
      <div ref={engine.lightRef} className="light" aria-hidden="true" />
    </div>
  );
});
