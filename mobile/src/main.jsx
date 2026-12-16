import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import { GazeCalibration, useGaze } from 'react-gaze-tracker';
import { httpsUrl, pageScript, runAgent } from './agent.js';
import { createAgentCore } from './agent-core.js';
import './style.css';

// Only the local app shell has this bridge. The separate browser view has none.
const Browser = registerPlugin('GlanceBrowser');
const localAsset = (path) => new URL(path, document.baseURI).href;
globalThis.__REACT_GAZE_ASSETS__ = { wasm: localAsset('mediapipe/wasm'), faceModel: localAsset('mediapipe/face_landmarker.task') };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function makeChat(provider, key, model, messages, tools) {
  const isH = provider === 'h';
  const url = isH ? 'https://example.invalid/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions';
  const data = { model: model.trim() || (isH ? 'legacy-model-1' : 'openrouter/free'), messages, tools, tool_choice: 'required', max_tokens: 2000 };
  if (isH) data.chat_template_kwargs = { enable_thinking: true };
  const response = await CapacitorHttp.post({ url, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, data, connectTimeout: 15000, readTimeout: 120000 });
  if (response.status < 200 || response.status >= 300) throw new Error(`Model request failed (HTTP ${response.status}). Check your key, model and quota.`);
  const body = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
  if (!body?.choices?.[0]?.message) throw new Error('The model returned no response.');
  return body.choices[0].message;
}

function App() {
  const native = Capacitor.isNativePlatform();
  const [address, setAddress] = useState('https://www.wikipedia.org/');
  const [pageUrl, setPageUrl] = useState('');
  const [status, setStatus] = useState('Ready');
  const [settings, setSettings] = useState(false);
  const [provider, setProvider] = useState('h');
  const [key, setKey] = useState(''); // session only; never saved in page storage
  const [model, setModel] = useState('');
  const [task, setTask] = useState('');
  const [taskMenu, setTaskMenu] = useState(false);
  const [running, setRunning] = useState(false);
  const [pending, setPending] = useState(null);
  const [cal, setCal] = useState(false);
  const [startCal, setStartCal] = useState(false);
  const [armed, setArmed] = useState(null);
  const [looking, setLooking] = useState(null);
  const slot = useRef(null), pendingRef = useRef(null), controller = useRef(null), runningRef = useRef(false), coreRef = useRef(null);
  const picks = useRef([]), lookingRef = useRef(null), armedRef = useRef(null), actionRef = useRef(() => {}), gazeActive = useRef(true);
  gazeActive.current = !settings && !cal;
  const onGaze = useCallback(({ x, y }) => {
    if (!gazeActive.current) { picks.current = []; return; }
    const buttons = Array.from(document.querySelectorAll('[data-gaze-action]'));
    const hit = buttons.find((button) => {
      const r = button.getBoundingClientRect();
      return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
    });
    const id = hit?.dataset.gazeAction ?? null;
    lookingRef.current = id;
    setLooking((old) => old === id ? old : id);
    const now = performance.now();
    picks.current.push({ t: now, id });
    while (picks.current.length && picks.current[0].t < now - 1600) picks.current.shift();
  }, []);
  const gaze = useGaze({ onGaze, soundStyle: 'pick', onSelect: () => {
    if (!gazeActive.current) return;
    const now = performance.now();
    const prior = picks.current.filter((p) => p.t <= now - 250);
    const sample = prior.length ? prior[prior.length - 1] : picks.current.at(-1);
    const id = sample?.id;
    if (!id || now - sample.t > 1000) return;
    const previous = armedRef.current;
    if (previous?.id === id && now - previous.at < 8000) {
      armedRef.current = null; setArmed(null); actionRef.current(id);
    } else {
      armedRef.current = { id, at: now }; setArmed(id);
    }
  } });
  useEffect(() => { armedRef.current = null; setArmed(null); picks.current = []; }, [settings, cal, pending, running]);
  useEffect(() => {
    if (startCal && gaze.status === 'ready') { setStartCal(false); setCal(true); }
    if (startCal && gaze.status === 'error') { setStartCal(false); setStatus(gaze.error?.message || 'Could not start the camera.'); }
  }, [startCal, gaze.status, gaze.error]);
  useEffect(() => {
    const suspend = () => {
      controller.current?.abort();
      coreRef.current?.cancel();
      pendingRef.current?.resolve(null); pendingRef.current = null; setPending(null); setCal(false); setStartCal(false); gaze.stop();
    };
    const onVisibility = () => { if (document.hidden) suspend(); };
    document.addEventListener('visibilitychange', onVisibility);
    let subscription;
    if (native) Browser.addListener('suspend', suspend).then((item) => { subscription = item; });
    return () => { document.removeEventListener('visibilitychange', onVisibility); subscription?.remove(); suspend(); };
  }, [native, gaze.stop]);

  const placeBrowser = useCallback(async () => {
    if (!native || !slot.current) return;
    const r = slot.current.getBoundingClientRect();
    const visible = !settings && !cal && r.width > 10 && r.height > 10;
    try { await Browser.frame({ x: r.left, y: r.top, width: r.width, height: r.height, visible }); }
    catch (e) { setStatus(`Browser unavailable: ${e.message}`); }
  }, [native, settings, cal]);
  useEffect(() => {
    if (!native) return;
    const update = () => { void placeBrowser(); };
    const observer = new ResizeObserver(update);
    if (slot.current) observer.observe(slot.current);
    window.addEventListener('resize', update); window.addEventListener('scroll', update, true);
    update();
    return () => { observer.disconnect(); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [native, placeBrowser]);
  useEffect(() => {
    if (!native) return;
    let active = true; const subscriptions = [];
    Browser.addListener('page', ({ url }) => { if (url) { setPageUrl(url); setAddress(url); } }).then((s) => { if (active) subscriptions.push(s); else s.remove(); });
    Browser.addListener('resume', () => { window.requestAnimationFrame(() => { void placeBrowser(); }); }).then((s) => { if (active) subscriptions.push(s); else s.remove(); });
    return () => { active = false; subscriptions.forEach((s) => s.remove()); };
  }, [native, placeBrowser]);

  const visit = async () => {
    document.activeElement?.blur();
    if (!native) { setStatus('The in-app browser is available in the mobile app.'); return; }
    try { const url = httpsUrl(address); await Browser.navigate({ url, expectedUrl: pageUrl }); setStatus('Opening page…'); }
    catch (e) { setStatus(e.message); }
  };
  const stop = () => {
    controller.current?.abort();
    coreRef.current?.cancel();
    pendingRef.current?.resolve(null); pendingRef.current = null; setPending(null);
    setStatus('Stopping…');
  };
  const ask = (question, options) => new Promise((resolve) => {
    const entry = { question, options, resolve };
    pendingRef.current = entry; setPending(entry);
  });
  const respond = (value) => {
    const entry = pendingRef.current;
    if (!entry) return;
    pendingRef.current = null; setPending(null); entry.resolve(value);
  };
  const startTask = async (requestedTask = task) => {
    document.activeElement?.blur();
    if (runningRef.current) return;
    if (!native) { setStatus('Run this on the mobile app to use the browser assistant.'); return; }
    if (!key.trim()) { setTask(requestedTask); setStatus('Add a model API key for this session.'); setSettings(true); return; }
    if (!requestedTask.trim()) { setStatus('Enter a task first.'); return; }
    setSettings(false); setTaskMenu(false); runningRef.current = true; setRunning(true);
    const abort = new AbortController(); controller.current = abort;
    let core;
    try {
      core = await createAgentCore(localAsset('agent/agent_core.wasm'));
      coreRef.current = core;
      await wait(250);
      const r = slot.current?.getBoundingClientRect();
      if (r) await Browser.frame({ x: r.left, y: r.top, width: r.width, height: r.height, visible: true });
      await wait(250);
      const outcome = await runAgent({ task: requestedTask.trim(), browser: Browser, core, signal: abort.signal, onStatus: setStatus,
        chat: (messages, tools) => makeChat(provider, key.trim(), model, messages, tools),
        confirm: async (question) => (await ask(question, ['Yes', 'No'])) === 'Yes',
        ask: async (question, options) => await ask(question, options),
      });
      setStatus(outcome);
    } catch (e) { setStatus(e.name === 'AbortError' ? 'Stopped.' : e.message); }
    finally { core?.cancel(); if (coreRef.current === core) coreRef.current = null; pendingRef.current = null; setPending(null); runningRef.current = false; setRunning(false); controller.current = null; }
  };
  const direct = async (name) => {
    if (name === 'stop') return stop();
    if (name.startsWith('answer:')) return respond(name.slice(7));
    if (name === 'ask') { setTaskMenu(true); return; }
    if (name === 'menu-back') { setTaskMenu(false); return; }
    if (name.startsWith('task:')) { await startTask(name.slice(5)); return; }
    if (!native) { setStatus('Open the mobile app to browse.'); return; }
    try {
      if (name === 'back') await Browser.back({ expectedUrl: pageUrl });
      else await Browser.evaluate({ script: pageScript('scroll', { direction: name }), expectedUrl: pageUrl });
    } catch (e) { setStatus(e.message); }
  };
  actionRef.current = direct;
  let actions = [];
  if (pending) actions = [...pending.options.map((value) => ({ id: `answer:${value}`, label: value })), { id: 'stop', label: 'Stop' }];
  else if (running) actions = [{ id: 'stop', label: 'Stop' }];
  else if (taskMenu) actions = [{ id: 'task:Summarize what is visible on this page.', label: 'Summarize page' }, { id: 'task:Find and open the search on this site.', label: 'Find search' }, { id: 'task:Describe the main action available on this page.', label: 'Main action' }, { id: 'menu-back', label: 'Back' }];
  else actions = [{ id: 'up', label: 'Scroll up' }, { id: 'down', label: 'Scroll down' }, { id: 'back', label: 'Go back' }, { id: 'ask', label: 'Ask Glance' }];
  return <main>
    <header><div><span className="eyemark">◉</span> <strong>Glance</strong></div><button className="plain" onClick={() => setSettings(true)}>Task & settings</button></header>
    <div className="address"><input aria-label="Web address" value={address} onChange={(e) => setAddress(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && visit()} /><button onClick={visit}>Go</button></div>
    <div className="browser" ref={slot} aria-label="In-app browser">{!native && <p>Mobile browser preview</p>}</div>
    <div className="message" role="status"><strong>{pending ? pending.question : status}</strong><span>{gaze.calibrated ? 'Look, then close your eyes twice to choose.' : 'Start eye tracking or tap a tile.'}</span></div>
    <div className="grid">{actions.map(({ id, label }) => <button key={id} data-gaze-action={id} className={'tile' + (looking === id ? ' looking' : '') + (armed === id ? ' armed' : '')} onClick={() => direct(id)}>{label}{armed === id && <small>Close eyes again</small>}</button>)}</div>
    <footer><button className="plain" onClick={() => { if (gaze.status === 'idle' || gaze.status === 'error') { setStartCal(true); void gaze.start(); } else setCal(true); }} disabled={gaze.status === 'loading'}>{gaze.status === 'loading' ? 'Starting camera…' : gaze.status === 'idle' || gaze.status === 'error' ? 'Start eye tracking' : 'Calibrate eyes'}</button>{gaze.status !== 'idle' && <button className="plain" onClick={() => { gaze.stop(); setCal(false); setStartCal(false); }}>Stop camera</button>}</footer>
    {settings && <div className="sheet" role="dialog" aria-modal="true" aria-label="Task and settings"><div className="sheet-head"><h1>Ask Glance</h1><button className="plain" onClick={() => setSettings(false)}>Close</button></div>
      <p>Start a task to share the current website address and screenshots with the model provider. Screenshots may contain private information. The camera stays on this device.</p>
      <label>Task<textarea rows="3" value={task} onChange={(e) => setTask(e.target.value)} placeholder="What would you like to do?" /></label>
      <label>Model provider<select value={provider} onChange={(e) => { setProvider(e.target.value); setKey(''); setModel(''); }}><option value="h">legacy provider</option><option value="openrouter">OpenRouter</option></select></label>
      <label>API key <span>(kept only until the app closes)</span><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label>
      <label>Model <span>(optional)</span><input value={model} onChange={(e) => setModel(e.target.value)} placeholder={provider === 'h' ? 'legacy-model-1' : 'openrouter/free'} /></label>
      <p>Approvals are required before the assistant clicks, types or navigates. Some websites do not accept automated input.</p>
      <button className="primary" onClick={() => startTask()} disabled={running}>Start task</button>
    </div>}
    <GazeCalibration gaze={gaze} active={cal} onDone={(result) => { setCal(false); if (result) setStatus(`Calibration ${result.quality}: ${result.hits}/${result.total} checks.`); }} />
    {pageUrl && <span className="sr-only">Current page: {pageUrl}</span>}
  </main>;
}
createRoot(document.getElementById('root')).render(<App />);
