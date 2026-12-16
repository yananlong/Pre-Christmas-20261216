import { useCallback, useEffect, useRef, useState } from "react";
import { useGaze } from "react-gaze-tracker";
import { useSettings } from "../lib/storage.js";
import { activeTab, ensureOverlay, isScriptable, toPage } from "../lib/page.js";
import { suggestActions, presetsFor } from "../lib/suggest.js";
import { pressKeys } from "../lib/game.js";
import { runAgent } from "../lib/agent.js";
import { agentLabel, hasProvider, missingProviderMessage, providerFor } from "../lib/llm.js";
import { speak, stopSpeaking, record, listen, cue } from "../lib/voice.js";
import { Field, Icon, Segmented, GridGlyph, DistanceMeter } from "./ui.jsx";
import { flowFor } from "../lib/flows.js";
import { Onboarding, DEMO_SITES } from "./Onboarding.jsx";
import { Settings } from "./Settings.jsx";
import { useNewBuild, updateNow } from "../lib/live.js";

export default function App() {
  const [s, update] = useSettings();
  if (!s) return <Field />;
  return <Main s={s} update={update} />;
}

const host = (url) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };

function Main({ s, update }) {
  const sRef = useRef(s); sRef.current = s;
  const n = s.grid * s.grid;

  // ---- page / tab ------------------------------------------------------------------------------
  const [tab, setTab] = useState(null);
  const [pageW, setPageW] = useState(1280);
  const [hello, setHello] = useState(0);
  const pageOk = !!tab && isScriptable(tab.url);

  // ---- gaze ------------------------------------------------------------------------------------
  const [mode, setModeState] = useState("off"); // off | test | control
  const modeRef = useRef(mode);
  const setMode = (m) => { modeRef.current = m; setModeState(m); };
  const [calibrating, setCalibrating] = useState(false);
  const calibratingRef = useRef(false);
  const [calResult, setCalResult] = useState(null);
  const [calProgress, setCalProgress] = useState(0);
  // Onboarding practice: its own tiles on the page, and its own handler for a long blink.
  const [practice, setPracticeState] = useState(null); // { grid, labels, onPick }
  const practiceRef = useRef(null);
  const setPractice = useCallback((p) => { practiceRef.current = p; setPracticeState(p); }, []);
  const [calError, setCalError] = useState(null);
  const [camError, setCamError] = useState(null);
  const [testHits, setTestHits] = useState(0);
  const [armed, setArmedState] = useState(null);
  const armedRef = useRef(null);
  const armTimer = useRef(0);
  const setArmed = (q) => {
    armedRef.current = q; setArmedState(q); clearTimeout(armTimer.current);
    if (q != null) armTimer.current = setTimeout(() => setArmed(null), 8000);
  };

  // ---- actions + agent -------------------------------------------------------------------------
  const [actions, setActions] = useState(() => presetsFor("", n));
  const actionsRef = useRef(actions); actionsRef.current = actions;
  const [suggest, setSuggest] = useState({ loading: false, source: "presets", error: null });
  const cache = useRef(new Map());
  const [run, setRun] = useState(null); // { action, idx, events, status, answer }
  const runningRef = useRef(false);
  const abortRef = useRef(null);
  const stopArm = useRef(0);
  const [confirmQ, setConfirmQ] = useState(null);
  const confirmRef = useRef(null); confirmRef.current = confirmQ;
  const [showSettings, setShowSettings] = useState(false);
  const [typed, setTyped] = useState("");
  const [rec, setRec] = useState(null);
  const [listening, setListening] = useState(false);
  const [toast, setToast] = useState(null);

  const onSelect = useCallback((q) => {
    if (calibratingRef.current) return;
    if (practiceRef.current) { practiceRef.current.onPick(q); return; }
    const g = sRef.current.grid;
    const c = confirmRef.current;
    if (c?.options) { const o = c.options[q]; if (o) c.resolve(o); return; }
    if (c) {
      c.resolve((q % g) * 2 < g); // left half = yes, right half = no, whatever the grid size
      return;
    }
    if (runningRef.current) { // a stray blink must not kill a run: stop needs two long blinks within 3 s
      const now = Date.now();
      if (now - stopArm.current < 3000) { stopArm.current = 0; abortRef.current?.abort(); speak("Stopping."); }
      else { stopArm.current = now; setToast("Long-blink again within 3 seconds to stop."); }
      return;
    }
    const a = actionsRef.current[q];
    if (modeRef.current === "test") {
      toPage("select", { cell: q, tag: "Selected" }); setTestHits((h) => h + 1);
      speak(a?.title || `Cell ${q + 1}`);
      return;
    }
    if (modeRef.current !== "control" || !a) return;
    if (a.keys) { toPage("select", { cell: q, tag: "Pressed" }); runActionRef.current(a, q); return; } // game keys fire on one blink
    if (armedRef.current === q) {
      setArmed(null); toPage("select", { cell: q });
      runActionRef.current(a, q);
    } else {
      setArmed(q); toPage("select", { cell: q, armed: true });
      speak(`${a.title}. Blink again to start.`);
    }
  }, []);

  const voicePromptRef = useRef(() => {});
  const [menuHidden, setMenuHidden] = useState(false);
  const lastTriple = useRef(0);
  const gaze = useGaze({
    grid: s.grid, onSelect, sound: true, soundStyle: "pick",
    onTripleBlink: () => { lastTriple.current = performance.now(); voicePromptRef.current(); },
    modelBaseUrl: chrome.runtime.getURL(""),
    // The fixation dead-zone is in this panel's pixels; scale it to the page the user looks at.
    smoothing: { deadzonePx: (22 * innerWidth) / Math.max(320, pageW) },
  });
  const gazeRef = useRef(gaze); gazeRef.current = gaze;
  // Practice uses its own 2 × 2, so the tracker splits the screen the same way while it runs.
  useEffect(() => { const g = practice?.grid ?? s.grid; if (gaze.grid !== g) gaze.setGrid(g); }, [s.grid, practice?.grid]); // eslint-disable-line

  // ---- tab tracking ----------------------------------------------------------------------------
  const tabRef = useRef(null);
  const refreshTab = useCallback(async () => {
    const t = await activeTab();
    if (tabRef.current && t && tabRef.current.id !== t.id) toPage("grid", { visible: false }, tabRef.current.id);
    tabRef.current = t; setTab((p) => (t ? (p && p.id === t.id && p.url === t.url && p.title === t.title ? p : { id: t.id, url: t.url, title: t.title, windowId: t.windowId }) : null));
    if (t && isScriptable(t.url)) {
      const p = await ensureOverlay(t.id).catch(() => null);
      if (p?.w) setPageW(p.w);
    }
  }, []);
  useEffect(() => {
    refreshTab();
    const onAct = () => refreshTab();
    const onUpd = (id, info) => { if (id === tabRef.current?.id && (info.status === "complete" || info.url)) refreshTab(); };
    const onMsg = (m, sender) => {
      if (!m?.eyenav) return;
      if (m.type === "hello" && sender.tab?.id === tabRef.current?.id) setHello((h) => h + 1);
    };
    chrome.tabs.onActivated.addListener(onAct);
    chrome.tabs.onUpdated.addListener(onUpd);
    chrome.runtime.onMessage.addListener(onMsg);
    return () => { chrome.tabs.onActivated.removeListener(onAct); chrome.tabs.onUpdated.removeListener(onUpd); chrome.runtime.onMessage.removeListener(onMsg); };
  }, [refreshTab]);

  // Keep a port open to the page: when the panel closes, the overlay clears itself.
  useEffect(() => {
    if (!pageOk) return;
    let port;
    try { port = chrome.tabs.connect(tab.id, { name: "eyenav-panel" }); } catch { return; }
    return () => { try { port.disconnect(); } catch { /* gone */ } };
  }, [tab?.id, pageOk, hello]);

  // ---- overlay sync ----------------------------------------------------------------------------
  const running = run?.status === "running";
  runningRef.current = running;
  const gridVisible = gaze.calibrated && !calibrating && (confirmQ || practice ? true : !running && mode !== "off" && !menuHidden);
  useEffect(() => {
    if (!pageOk) return;
    if (practice) { toPage("grid", { visible: gridVisible, grid: practice.grid, labels: practice.labels, mode: "practice" }); return; }
    toPage("grid", { visible: gridVisible, grid: s.grid, labels: confirmQ?.options ? confirmQ.options.map((o, i) => ({ emoji: String(i + 1), title: o, detail: confirmQ.question })) : actions, mode: confirmQ ? (confirmQ.options ? "choose" : "confirm") : mode, confirmText: confirmQ?.question });
  }, [gridVisible, s.grid, actions, mode, confirmQ, practice, tab?.id, pageOk, hello]);
  useEffect(() => {
    if (!pageOk || !gaze.calibrated || calibrating) return;
    toPage("gaze", gaze.gaze ? { x: gaze.gaze.x, y: gaze.gaze.y, cell: gaze.quadrant, blink: gaze.blinkProgress } : { x: null });
  }, [gaze.gaze, gaze.quadrant, gaze.blinkProgress, gaze.calibrated, calibrating, pageOk]);

  useEffect(() => {
    if (!pageOk) return;
    const visible = gaze.calibrated && !calibrating && mode !== "off";
    toPage("tuner", { visible, status: gaze.distance.status, ratio: gaze.distance.ratio });
  }, [gaze.distance.status, gaze.distance.ratio, gaze.calibrated, calibrating, mode, tab?.id, pageOk, hello]);
  // Two quick blinks (and no third within the triple-blink gap) toggle the action menu on the page.
  useEffect(() => {
    if (gaze.blinkCount !== 2) return;
    const t0 = performance.now();
    const id = setTimeout(() => {
      if (lastTriple.current > t0 || !gaze.calibrated || calibratingRef.current || runningRef.current || confirmRef.current) return;
      if (modeRef.current === "off") { setMode("control"); setMenuHidden(false); cue("done"); speak("Menu."); return; }
      setMenuHidden((h) => { cue(h ? "done" : "tick"); speak(h ? "Menu." : "Menu hidden."); return !h; });
    }, 750);
    return () => clearTimeout(id);
  }, [gaze.blinkCount]); // eslint-disable-line
  useEffect(() => { if (pageOk && gaze.blinkCount) toPage("blinks", { n: gaze.blinkCount }); }, [gaze.blinkCount, pageOk]);

  // ---- camera ----------------------------------------------------------------------------------
  const startCamera = useCallback(async () => {
    setCamError(null);
    try {
      const st = await navigator.mediaDevices.getUserMedia({ video: true });
      st.getTracks().forEach((t) => t.stop());
    } catch {
      // Side panels cannot show the permission prompt: ask once in a normal tab.
      speak("Please allow the camera in the new tab.");
      const granted = new Promise((res) => {
        const on = (m) => { if (m?.eyenav && m.type === "perm-granted") { chrome.runtime.onMessage.removeListener(on); res(true); } };
        chrome.runtime.onMessage.addListener(on);
        setTimeout(() => { chrome.runtime.onMessage.removeListener(on); res(false); }, 120_000);
      });
      await chrome.tabs.create({ url: chrome.runtime.getURL("permission.html") });
      if (!(await granted)) { setCamError("Camera access was not granted."); return false; }
    }
    await gazeRef.current.start();
    return true;
  }, []);

  // ---- calibration (narrated) ------------------------------------------------------------------
  const calibrate = useCallback(async () => {
    setCalError(null);
    const t = await activeTab();
    if (!t || !isScriptable(t.url)) { setCalError("Open a website first: calibration runs on the page."); return { error: "no-page" }; }
    const p = await ensureOverlay(t.id).catch(() => null);
    if (!p) { setCalError("Can't draw on this page. Try another site."); return { error: "no-page" }; }
    setPageW(p.w);
    const g = gazeRef.current;
    if (g.status === "idle" || g.status === "error") { if (!(await startCamera())) return { error: "camera" }; }
    calibratingRef.current = true; setCalibrating(true); setCalProgress(0); setCalResult(null);
    const caption = (text) => toPage("cal:caption", { text }, t.id);
    try {
      toPage("grid", { visible: false }, t.id);
      toPage("cal:begin", {}, t.id);
      caption("Look at the black dot");
      await speak("Look at the black dot and follow it with your eyes. Keep your head still.");
      if (!(await gazeRef.current.waitForFace(800, 20_000))) throw new Error("I can't see your face. Check the light and the camera, then try again.");
      caption("");
      const said = { trace: false, validate: false };
      const r = await gazeRef.current.calibrate((target, phase, info) => {
        toPage("cal:show", { target, phase, info }, t.id);
        const k = info?.steps ? Math.min(1, ((info.step || 0) + (phase === "capture" ? 0.5 : phase === "trace" || phase === "travel" ? 0.9 : 0)) / info.steps) : 0;
        setCalProgress((p) => Math.max(p, phase === "fitting" ? 0.97 : phase.startsWith("validate") ? Math.max(0.82, p + 0.02) : k * 0.8));
        if (phase === "trace" && !said.trace) { said.trace = true; caption("Follow the dot as it glides"); speak("Now follow it as it glides."); setTimeout(() => caption(""), 2500); }
        if (phase.startsWith("validate") && !said.validate) { said.validate = true; caption("Quick check: look at each black dot"); speak("Nearly done. Look at each black dot."); }
      });
      setCalProgress(1); setCalResult(r);
      if (sRef.current.onboarded) speak(r.quality === "poor" ? "That was hard to follow. You may want to calibrate again." : "Calibrated.");
      return r;
    } catch (e) {
      setCalError(e.message || String(e));
      if (sRef.current.onboarded) speak("Calibration didn't finish. Let's try again.");
      return { error: /face/i.test(e.message) ? "face" : "other" };
    } finally {
      toPage("cal:end", {}, t.id);
      calibratingRef.current = false; setCalibrating(false);
    }
  }, [startCamera]);

  // ---- suggestions -----------------------------------------------------------------------------
  // Suggestions are cached per page (origin + path, ignoring #hash / ?query churn), failures included,
  // so nothing refetches in a loop. Only a new page, a grid-size change, or the refresh button asks again.
  const pageKey = (u) => { try { const x = new URL(u); return x.origin + x.pathname; } catch { return u || ""; } };
  const inflight = useRef("");
  const refreshActions = useCallback(async (force = false) => {
    const t = tabRef.current;
    if (!t || !isScriptable(t.url)) { setActions(presetsFor("", n)); setSuggest({ loading: false, source: "presets", error: null }); return; }
    const who = hasProvider(sRef.current) ? providerFor(sRef.current, "suggestModel").name : "none";
    const key = `${n}|${pageKey(t.url)}|${who}`;
    if (!force && cache.current.has(key)) { const c = cache.current.get(key); setActions(c.actions); setSuggest({ loading: false, source: c.source, error: c.error || null }); return; }
    if (inflight.current === key) return;
    inflight.current = key;
    setActions(presetsFor(t.url, n));
    setSuggest({ loading: hasProvider(sRef.current), source: "presets", error: null });
    try {
      const r = await suggestActions({ tab: t, n, settings: sRef.current });
      cache.current.set(key, r);
      if (pageKey(tabRef.current?.url) !== pageKey(t.url)) return; // navigated meanwhile
      setActions(r.actions);
      setSuggest({ loading: false, source: r.source, error: r.error || null });
    } catch (e) {
      cache.current.set(key, { actions: presetsFor(t.url, n), source: "presets", error: e.message });
      setSuggest({ loading: false, source: "presets", error: e.message });
    } finally { inflight.current = ""; }
  }, [n]);
  const shownKey = tab?.url ? pageKey(tab.url) : "";
  useEffect(() => {
    if (!s.onboarded) { setActions(presetsFor(tab?.url || "", n)); return; }
    if (running) return; // never touch the menu mid-run
    const id = setTimeout(() => refreshActions(false), 1200);
    return () => clearTimeout(id);
  }, [shownKey, n, s.onboarded, running, refreshActions]); // eslint-disable-line

  // ---- run an action ---------------------------------------------------------------------------
  const push = useCallback((item) => setRun((r) => (r ? { ...r, thread: [...r.thread, item] } : r)), []);
  const confirm = useCallback((question) => new Promise((resolve) => {
    let settled = false;
    push({ type: "assistant", text: question });
    const done = (v) => {
      if (settled) return;
      settled = true; confirmRef.current = null; setConfirmQ(null);
      push({ type: "user", text: v ? "Yes" : "No" });
      speak(v ? "Okay." : "Okay, I won't."); resolve(v);
    };
    setConfirmQ({ question, resolve: done });
    speak(`${question} Long-blink on the left for yes, or on the right for no.`);
  }), [push]);

  const ask = useCallback((question, options) => new Promise((resolve) => {
    let settled = false;
    push({ type: "assistant", text: question });
    const done = (v) => {
      if (settled) return;
      settled = true; confirmRef.current = null; setConfirmQ(null);
      if (v) push({ type: "user", text: v });
      if (v) speak(`Okay, ${v}.`); resolve(v || null);
    };
    setConfirmQ({ question, options, resolve: done });
    speak(`${question} ${options.join(", or ")}.`);
  }), [push]);

  const runAction = useCallback(async (action, idx = -1) => {
    if (action.keys) { // game control: press the keys right now, no agent
      const t = await activeTab();
      if (!t || !isScriptable(t.url)) return;
      if (idx >= 0) toPage("select", { cell: idx, tag: "Pressed" });
      try { await pressKeys(t.id, action.keys, action.hold); } catch (e) { setToast(`Couldn't press ${action.keys[0]}: ${e.message}`); }
      return;
    }
    if (runningRef.current) return;
    const t = await activeTab();
    if (!t || !isScriptable(t.url)) { setToast("Open a website first."); return; }
    if (!hasProvider(sRef.current)) { setToast(missingProviderMessage(sRef.current)); setShowSettings(true); return; }
    const ctl = new AbortController(); abortRef.current = ctl;
    runningRef.current = true;
    const hasFlow = !!flowFor(action, t.url);
    setRun({ action, idx, thread: hasFlow
      ? [{ type: "user", text: action.title }, { type: "assistant", text: "Sure. A few quick questions first." }]
      : [{ type: "user", text: action.task }, ...(action.steps?.length ? [{ type: "assistant", text: "Here's my plan:", plan: action.steps }] : [])], status: "running", answer: null, waiting: null });
    speak(`Starting: ${action.title}.`);
    const onEvent = (ev) => setRun((r) => {
      if (!r) return r;
      if (ev.kind === "wait") return { ...r, waiting: ev.seconds };
      if (ev.kind !== "step") return { ...r, waiting: null };
      const thread = [...r.thread];
      const k = thread.findIndex((e) => e.type === "step" && e.step === ev.step && e.name === ev.name);
      const item = { type: "step", step: ev.step, name: ev.name, label: ev.label, state: ev.state, result: ev.result };
      if (k >= 0) thread[k] = item; else thread.push(item);
      return { ...r, thread, waiting: null };
    });
    try {
      // Hard-coded booking flows: the panel asks every question itself, one bubble at a time.
      const flow = flowFor(action, t.url);
      if (flow) {
        const answers = {};
        for (const q of flow.questions) {
          if (q.when && !q.when(answers)) continue;
          const a = await ask(q.question, q.options);
          if (ctl.signal.aborted || !a) throw new DOMException("Stopped", "AbortError");
          answers[q.key] = a;
        }
        const built = flow.build(answers);
        action = { ...action, task: built.task, steps: built.steps, questions: [] };
        setRun((r) => r && ({ ...r, thread: [...r.thread, { type: "assistant", text: "Thanks, that's everything. Here's my plan:", plan: built.steps }] }));
      }
      const res = await runAgent({ tabId: t.id, action, settings: sRef.current, signal: ctl.signal, onEvent, confirm, ask });
      setRun((r) => ({ ...r, status: res.ok ? "done" : "stopped", answer: res.answer, thread: [...r.thread, { type: "assistant", text: res.answer, final: true, bad: !res.ok }] }));
      speak(res.answer);
    } catch (e) {
      if (e.name === "AbortError") { setRun((r) => ({ ...r, status: "stopped", answer: "Stopped.", thread: [...r.thread, { type: "assistant", text: "Stopped.", final: true, bad: true }] })); return; }
      setRun((r) => ({ ...r, status: "error", answer: e.message, thread: [...r.thread, { type: "assistant", text: e.message, final: true, bad: true }] }));
      speak("Sorry, the agent hit a problem.");
    } finally {
      runningRef.current = false; abortRef.current = null;
      confirmRef.current?.resolve(confirmRef.current?.options ? null : false);
      cache.current.clear();
      refreshTab();
    }
  }, [confirm, ask, refreshTab]);
  const runActionRef = useRef(runAction); runActionRef.current = runAction;

  const stop = () => { abortRef.current?.abort(); confirmRef.current?.resolve(confirmRef.current?.options ? null : false); };

  const runTyped = (text) => {
    const task = text.trim();
    if (!task) return;
    setTyped("");
    runAction({ emoji: "💬", title: task.length > 34 ? `${task.slice(0, 32)}…` : task, detail: "Your request", task, steps: [] });
  };

  // Triple blink → listen → Voxtral → (read back, long-blink Yes/No) → agent.
  const listenRef = useRef(null);
  const voicePrompt = useCallback(async () => {
    if (listenRef.current) { listenRef.current.stop(); return; } // blink again to send early
    if (modeRef.current === "off" || calibratingRef.current || runningRef.current || confirmRef.current) return;
    const cfg = sRef.current;
    if (!cfg.mistralKey) { setToast("Add a Mistral key in Settings to speak your task."); setShowSettings(true); return; }
    if (!hasProvider(cfg)) { setToast(missingProviderMessage(cfg)); setShowSettings(true); return; }
    const pageMsg = (m) => toPage("voice", m);
    let h;
    try {
      toPage("grid", { visible: false });
      setArmed(null);
      pageMsg({ state: "listen", level: 0 });
      h = await listen({
        hints: [host(tabRef.current?.url), tabRef.current?.title, ...actionsRef.current.map((a) => a.title)],
        onLevel: (l) => pageMsg({ state: "listen", level: l }),
        onPhase: () => pageMsg({ state: "think" }),
      });
    } catch (e) {
      pageMsg({ state: null }); cue("error");
      setToast(e.name === "NotAllowedError" ? "Microphone blocked. Allow it from the camera page in Settings." : e.message);
      return;
    }
    listenRef.current = h; setListening(true);
    try {
      const text = await h.done;
      listenRef.current = null; setListening(false);
      if (!text) { pageMsg({ state: null }); cue("error"); setToast("I didn't catch that. Triple-blink and try again."); return; }
      cue("done");
      pageMsg({ state: "heard", text: `“${text}”` });
      setTyped(text);
      let ok = true;
      if (sRef.current.confirmVoice) {
        await new Promise((r) => setTimeout(r, 600));
        pageMsg({ state: null });
        ok = await confirm(`I heard: ${text}. Run it?`);
      }
      pageMsg({ state: null });
      if (ok) runTyped(text); else setTyped("");
    } catch (e) {
      pageMsg({ state: null }); cue("error"); setToast(e.message);
    } finally { listenRef.current = null; setListening(false); pageMsg({ state: null }); }
  }, [confirm]); // eslint-disable-line
  voicePromptRef.current = voicePrompt;

  const dictate = async () => {
    if (rec) {
      const r = rec; setRec(null);
      try {
        const text = await r.stop();
        if (!text) { setToast("I didn't catch that."); return; }
        setTyped(text);
        speak(`You said: ${text}`);
        runTyped(text);
      } catch (e) { setToast(e.message); }
      return;
    }
    try { stopSpeaking(); setRec(await record()); }
    catch (e) { setToast(e.name === "NotAllowedError" ? "Microphone blocked. Allow it from the camera page in Settings." : e.message); }
  };

  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 5000); return () => clearTimeout(id); }, [toast]);

  const openSite = (url) => chrome.tabs.update(tabRef.current?.id, { url });
  const runCard = run ? <RunCard run={run} confirmQ={confirmQ} onStop={stop} onClose={() => setRun(null)} gazeOn={gaze.calibrated} /> : null;
  const holdTour = useRef(false); // setup saved itself but its "All set" screen is still showing
  const ctl = { runAction, runCard, running, pageOk, calibrate, calibrating, calResult, calError, calProgress, camError, startCamera, setMode, setPractice, testHits, actions, openSite, holdTour: () => { holdTour.current = true; } };

  // Setup saves onboarded: true as soon as the practice pick lands (so closing the panel on the
  // last screen is fine), but its "All set" screen stays until Done. Any other change of
  // onboarded (Settings, another window) opens or closes setup straight away.
  const newBuild = useNewBuild();
  const [tour, setTour] = useState(!s.onboarded);
  useEffect(() => {
    if (!s.onboarded) { holdTour.current = false; setTour(true); } else if (!holdTour.current) setTour(false);
  }, [s.onboarded]);

  // ---- render ----------------------------------------------------------------------------------
  const gazeChip = gaze.status === "loading" ? ["live", `Loading ${gaze.progress}`]
    : gaze.status === "error" ? ["bad", "Camera error"]
    : gaze.status === "idle" ? ["", "Camera off"]
    : calibrating ? ["live", "Calibrating"]
    : gaze.calibrated ? [calResult?.quality === "poor" ? "warn" : "ok", `Calibrated${calResult ? ` · ${calResult.quality}` : ""}`]
    : ["warn", "Not calibrated"];

  return (
    <>
      <Field />
      <div className="app">
        {newBuild && !running && !calibrating && (
          <div className="update-bar" role="status">
            <span>A new version of Wink Wink, Nudge Nudge is ready.</span>
            <button className="btn small primary" onClick={updateNow}>Update now</button>
          </div>
        )}
        <header className="bar glass">
          <span className="brand"><img src="icons/eyenav.svg" alt="" />Wink Wink, Nudge Nudge</span>
          {!tour && <span className={`chip ${gazeChip[0]}`}><span className="led" />{gazeChip[1]}</span>}
          <span className="sp" />
          <button className={`icon-btn ${s.muted ? "" : "on"}`} onClick={() => { if (!s.muted) stopSpeaking(); update({ muted: !s.muted }); }} aria-pressed={!s.muted} aria-label={s.muted ? "Unmute voice" : "Mute voice"} title={s.muted ? "Voice off" : "Voice on (Voxtral)"}>
            <Icon name={s.muted ? "muted" : "speaker"} />
          </button>
          <button className="icon-btn" onClick={() => setShowSettings(true)} aria-label="Settings"><Icon name="gear" /></button>
        </header>

        {tour ? (
          <Onboarding s={s} update={update} gaze={gaze} ctl={ctl} onClose={() => { holdTour.current = false; setTour(false); }} />
        ) : (
          <>
            <section className="glass card" aria-label="Eye tracking">
              <div className="actions-head">
                <h3>Eyes</h3>
                <Segmented label="Gaze mode" value={mode} onChange={(m) => { setArmed(null); setMode(m); }} options={[
                  { value: "off", label: "Off" }, { value: "test", label: "Test" }, { value: "control", label: <><Icon name="eye" /> Use</> },
                ]} />
              </div>
              <div className="row">
                {(gaze.status === "idle" || gaze.status === "error") && <button className="btn small primary" onClick={startCamera}>Turn on camera</button>}
                <button className="btn small" onClick={calibrate} disabled={calibrating || !pageOk}>{gaze.calibrated ? "Recalibrate" : "Calibrate"}</button>
                {calResult && <span className="muted">{calResult.hits}/{calResult.total} checks</span>}
              </div>
              {(gaze.status === "ready" || gaze.status === "tracking") && !gaze.calibrated && <div style={{ marginTop: 8 }}><DistanceMeter distance={gaze.distance} /></div>}
              {mode !== "off" && !gaze.calibrated && <p className="muted" style={{ marginTop: 8 }}>Calibrate first to see the grid on the page.</p>}
              {mode === "control" && gaze.calibrated && <p className="muted" style={{ marginTop: 8 }}>Look at a tile on the page, <b>long-blink</b> to pick it, <b>long-blink again</b> to start. <b>Blink twice quickly</b> to show or hide this menu, or <b>blink 3 times quickly</b> and say your task.</p>}
              {calError && <p className="err">{calError}</p>}
              {gaze.error && <p className="err">{String(gaze.error.message || gaze.error)}</p>}
              {camError && <p className="err">{camError}</p>}
            </section>

            <section className="glass card" aria-label="Actions">
              <div className="actions-head">
                <div>
                  <h3>Actions</h3>
                  <div className="muted">
                    {suggest.loading ? `${agentLabel(s)} is reading the page…` : suggest.source === "vision" ? `Suggested by the vision model for ${host(tab?.url)}` : suggest.source === "modal" ? `Suggested by Modal for ${host(tab?.url)}` : pageOk ? `Presets for ${host(tab?.url)}` : "Open a website"}
                  </div>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <Segmented label="Number of actions" value={s.grid} onChange={(g) => update({ grid: g })} options={[
                    { value: 2, label: <><GridGlyph n={2} />4</>, title: "4 actions (2 × 2)" },
                    { value: 3, label: <><GridGlyph n={3} />9</>, title: "9 actions (3 × 3)" },
                  ]} />
                  <button className="icon-btn" onClick={() => refreshActions(true)} disabled={suggest.loading || running} aria-label="Suggest again" title={`Ask ${agentLabel(s)} again`}><Icon name="refresh" /></button>
                </div>
              </div>
              <div className={`tiles g${s.grid}`}>
                {actions.slice(0, n).map((a, i) => (
                  <button key={`${i}-${a.title}`} className={`tile ${suggest.loading ? "skeleton" : ""} ${gaze.calibrated && mode !== "off" && gaze.quadrant === i ? "looking" : ""} ${armed === i ? "armed" : ""} ${running && run?.idx === i ? "running" : ""}`}
                    onClick={() => runAction(a, i)} disabled={running} title={a.task}>
                    <span className="num">{i + 1}</span>
                    <span className="emo">{a.emoji}</span>
                    <span className="t">{a.title}</span>
                    <span className="d">{a.detail}</span>
                  </button>
                ))}
              </div>
              {suggest.error && <p className="muted" style={{ marginTop: 6 }}>Using presets: {suggest.error.slice(0, 120)}</p>}
              <form className="ask" onSubmit={(e) => { e.preventDefault(); runTyped(typed); }}>
                <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Or say / type a task…" disabled={running} aria-label="Custom task" />
                <button type="button" className={`icon-btn mic ${rec ? "rec" : ""}`} onClick={dictate} disabled={running} aria-label={rec ? "Stop and send" : "Dictate with Voxtral"} title="Dictate (Voxtral)"><Icon name="mic" /></button>
                <button type="submit" className="icon-btn on" disabled={running || !typed.trim()} aria-label="Run task"><Icon name="send" /></button>
              </form>
              {!pageOk && <div className="quickgo">{DEMO_SITES.map((d) => <button key={d.url} className="btn small" onClick={() => openSite(d.url)}>{d.label}</button>)}</div>}
            </section>

            {run && <RunCard run={run} confirmQ={confirmQ} onStop={stop} onClose={() => setRun(null)} gazeOn={gaze.calibrated} />}
          </>
        )}
        {toast && <div className="glass card" role="status" style={{ padding: "10px 14px" }}>{toast}</div>}
      </div>
      {showSettings && <Settings s={s} update={update} onClose={() => setShowSettings(false)} onReplay={() => { setShowSettings(false); update({ onboarded: false }); }} />}
    </>
  );
}

function Composer({ q, gazeOn }) {
  const [text, setText] = useState("");
  if (!q.options) {
    return (
      <div className="composer">
        <div className="chips">
          <button className="chip-btn primary" onClick={() => q.resolve(true)}>Yes</button>
          <button className="chip-btn" onClick={() => q.resolve(false)}>No</button>
        </div>
        {gazeOn && <p className="muted">Or long-blink on the left of the page for Yes, right for No.</p>}
      </div>
    );
  }
  return (
    <div className="composer">
      <div className="chips">{q.options.map((o) => <button key={o} className="chip-btn primary" onClick={() => q.resolve(o)}>{o}</button>)}</div>
      <form className="ask" onSubmit={(e) => { e.preventDefault(); if (text.trim()) q.resolve(text.trim()); }}>
        <input className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Or type your own answer…" aria-label="Your answer" autoFocus />
        <button type="submit" className="icon-btn on" disabled={!text.trim()} aria-label="Send answer"><Icon name="send" /></button>
      </form>
      {gazeOn && <p className="muted">Or look at a tile on the page and long-blink to pick it.</p>}
    </div>
  );
}

function RunCard({ run, confirmQ, onStop, onClose, gazeOn }) {
  const running = run.status === "running";
  const list = useRef(null);
  useEffect(() => { list.current?.scrollTo({ top: 1e6, behavior: "smooth" }); }, [run.thread.length, confirmQ]);
  return (
    <section className="glass card chat" aria-label="Agent run" aria-live="polite">
      <div className="actions-head">
        <div>
          <h3>{running ? "Agent working" : run.status === "done" ? "Done" : run.status === "error" ? "Problem" : "Stopped"}</h3>
          <h2>{run.action.emoji} {run.action.title}</h2>
        </div>
        {running ? <button className="btn small danger" onClick={onStop}><Icon name="stop" /> Stop</button> : <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>}
      </div>
      <div className="thread" ref={list}>
        {run.thread.map((m, i) => {
          if (m.type === "step") {
            return (
              <div key={`s${i}`} className={`step ${m.state}`}>
                <span className="ic">{m.state === "done" ? "✓" : m.state === "error" ? "!" : m.step}</span>
                <div><div>{m.label}</div>{m.state === "error" && m.result && <div className="why">{m.result}</div>}</div>
              </div>
            );
          }
          return (
            <div key={`m${i}`} className={`msg ${m.type} ${m.final ? (m.bad ? "bad" : "final") : ""}`}>
              <div className="bubble">
                {m.text}
                {m.plan && <ol>{m.plan.map((p, k) => <li key={k}>{p}</li>)}</ol>}
              </div>
            </div>
          );
        })}
        {running && !confirmQ && <div className="step doing"><span className="ic">…</span><div>{run.waiting ? `Rate limited, retrying in ${run.waiting}s` : `${agentLabel(s)} is looking at the page…`}</div></div>}
      </div>
      {confirmQ && <Composer q={confirmQ} gazeOn={gazeOn} />}
      {running && gazeOn && !confirmQ && <p className="muted" style={{ marginTop: 8 }}>Long-blink twice to stop.</p>}
    </section>
  );
}
