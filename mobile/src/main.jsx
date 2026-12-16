import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import { GazeCalibration, useGaze } from 'react-gaze-tracker';
import { httpsUrl, pageScript, runAgent } from './agent.js';
import { createAgentCore } from './agent-core.js';
import './style.css';

// Only the local app shell has this bridge. The separate browser view has none.
const Browser = registerPlugin('GlanceBrowser');
const AndroidOverlay = registerPlugin('GlanceOverlay');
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
  const android = Capacitor.getPlatform() === 'android';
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
  const [overlayPermissions, setOverlayPermissions] = useState(null);
  const [overlayActive, setOverlayActive] = useState(false);
  const [overlayTarget, setOverlayTarget] = useState(null);
  const [overlayStatus, setOverlayStatus] = useState('');
  const [blinkMs, setBlinkMs] = useState(() => {
    const stored = Number(localStorage.getItem('glance.blinkHoldMs'));
    return Number.isFinite(stored) && stored >= 500 && stored <= 1500 ? stored : 700;
  });
  const slot = useRef(null), pendingRef = useRef(null), controller = useRef(null), runningRef = useRef(false), coreRef = useRef(null);
  const picks = useRef([]), lookingRef = useRef(null), armedRef = useRef(null), actionRef = useRef(() => {}), gazeActive = useRef(true);
  const overlayFocus = useRef({ active: false, packageName: null });
  overlayFocus.current = { active: android && overlayActive, packageName: overlayTarget?.packageName ?? null };
  const onGaze = useCallback(({ x, y, fx, fy }) => {
    if (!gazeActive.current) { picks.current = []; return; }
    let id = null;
    if (overlayFocus.current.active && overlayFocus.current.packageName) {
      // The native overlay uses the same normalized screen grid: up, down, back, pause.
      id = fy < 0.5 ? (fx < 0.5 ? 'up' : 'down') : (fx < 0.5 ? 'back' : 'pause');
    } else {
      const buttons = Array.from(document.querySelectorAll('[data-gaze-action]'));
      const hit = buttons.find((button) => {
        const r = button.getBoundingClientRect();
        return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
      });
      id = hit?.dataset.gazeAction ?? null;
    }
    lookingRef.current = id;
    setLooking((old) => old === id ? old : id);
    const now = performance.now();
    picks.current.push({ t: now, id });
    while (picks.current.length && picks.current[0].t < now - 1600) picks.current.shift();
  }, []);
  const gaze = useGaze({ onGaze, soundStyle: 'pick', longBlinkMs: blinkMs, selectOnRelease: true, onSelect: (_cell, startedAt) => {
    if (!gazeActive.current) return;
    const now = performance.now();
    const blinkStart = startedAt ?? now;
    const prior = picks.current.filter((p) => p.t <= blinkStart - 250);
    const sample = prior.length ? prior[prior.length - 1] : picks.current.at(-1);
    const id = sample?.id;
    if (!id || sample.t > blinkStart || blinkStart - sample.t > 1000) return;
    const previous = armedRef.current;
    if (previous?.id === id && now - previous.at < 8000) {
      armedRef.current = null; setArmed(null);
      const targetPackage = overlayFocus.current.packageName;
      if (overlayFocus.current.active && targetPackage) {
        void AndroidOverlay.select({ id, expectedPackage: targetPackage }).catch((error) => {
          setOverlayStatus(`The native action was rejected: ${error.message}`);
        });
      } else actionRef.current(id);
    } else {
      armedRef.current = { id, at: now }; setArmed(id);
    }
  } });
  gazeActive.current = !settings && !cal && (android && overlayActive
    ? !!overlayTarget?.packageName && gaze.calibrated
    : !document.hidden);
  useEffect(() => { armedRef.current = null; setArmed(null); picks.current = []; }, [settings, cal, pending, running]);
  const refreshOverlayPermissions = useCallback(async () => {
    if (!android) return null;
    try {
      const permissions = await AndroidOverlay.getPermissions();
      setOverlayPermissions(permissions);
      return permissions;
    } catch (error) {
      setOverlayStatus(`Overlay permission status unavailable: ${error.message}`);
      return null;
    }
  }, [android]);
  useEffect(() => {
    if (startCal && gaze.status === 'ready') { setStartCal(false); setCal(true); }
    if (startCal && gaze.status === 'error') { setStartCal(false); setStatus(gaze.error?.message || 'Could not start the camera.'); }
  }, [startCal, gaze.status, gaze.error]);
  useEffect(() => {
    const suspend = (keepCamera = false) => {
      controller.current?.abort();
      coreRef.current?.cancel();
      pendingRef.current?.resolve(null); pendingRef.current = null; setPending(null); setCal(false); setStartCal(false);
      if (!keepCamera) gaze.stop();
    };
    const onVisibility = () => {
      if (document.hidden) suspend(android && overlayActive && gaze.calibrated);
      else if (android) void refreshOverlayPermissions();
    };
    document.addEventListener('visibilitychange', onVisibility);
    let active = true; let subscription;
    if (native) Browser.addListener('suspend', () => suspend(android && overlayActive && gaze.calibrated)).then((item) => { if (active) subscription = item; else item.remove(); });
    return () => {
      active = false; document.removeEventListener('visibilitychange', onVisibility); subscription?.remove();
      controller.current?.abort(); coreRef.current?.cancel(); pendingRef.current?.resolve(null); pendingRef.current = null; gaze.stop();
    };
  }, [native, android, overlayActive, gaze.calibrated, refreshOverlayPermissions, gaze.stop]);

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
    if (!android) return;
    let active = true; const subscriptions = [];
    const listen = (event, handler) => AndroidOverlay.addListener(event, handler).then((subscription) => {
      if (active) subscriptions.push(subscription); else subscription.remove();
    });
    void refreshOverlayPermissions();
    void listen('select', ({ label, targetPackage }) => {
      setOverlayStatus(`${label || 'Native control'} was handled${targetPackage ? ` in ${targetPackage}` : ''}.`);
    });
    void listen('dismiss', () => {
      overlayFocus.current = { active: false, packageName: null };
      gazeActive.current = !document.hidden && gazeActive.current;
      setOverlayActive(false); setOverlayTarget(null); setOverlayStatus('The cross-app overlay was closed.');
    });
    void listen('targetChanged', ({ appName }) => {
      overlayFocus.current = { active: true, packageName: null };
      gazeActive.current = false;
      controller.current?.abort(); coreRef.current?.cancel();
      pendingRef.current?.resolve(null); pendingRef.current = null; setPending(null); setRunning(false); runningRef.current = false;
      picks.current = []; armedRef.current = null; setArmed(null); lookingRef.current = null; setLooking(null);
      setOverlayActive(true);
      setOverlayTarget(null);
      setOverlayStatus(`Switched to ${appName || 'another app'}; controls are paused until you approve that app in the overlay.`);
    });
    void listen('targetApproved', ({ appName, packageName }) => {
      overlayFocus.current = { active: true, packageName: packageName || null };
      setOverlayActive(true);
      setOverlayTarget(packageName ? { appName: appName || packageName, packageName } : null);
      picks.current = []; armedRef.current = null; setArmed(null); lookingRef.current = null; setLooking(null);
      setOverlayStatus(`${appName || 'App'} approved. Cross-app controls are limited to Scroll up, Scroll down, Back, and Pause.`);
    });
    void listen('targetDeclined', ({ appName }) => {
      overlayFocus.current = { active: true, packageName: null };
      gazeActive.current = false;
      gaze.stop(); setCal(false); setStartCal(false);
      setOverlayActive(true);
      setOverlayTarget(null);
      setOverlayStatus(`${appName || 'App'} declined. The overlay remains paused.`);
    });
    void listen('targetUnverified', ({ reason }) => {
      overlayFocus.current = { active: true, packageName: null };
      gazeActive.current = false;
      gaze.stop(); setCal(false); setStartCal(false);
      setOverlayActive(true);
      setOverlayTarget(null); setOverlayStatus(`Overlay actions are paused: ${reason || 'the foreground app could not be verified'}.`);
    });
    void listen('cameraUnavailable', ({ reason }) => {
      gazeActive.current = false;
      gaze.stop();
      setCal(false); setStartCal(false);
      setOverlayStatus(`Background eye tracking could not start: ${reason || 'Android did not grant camera foreground access'}.`);
    });
    void listen('cameraStopped', () => {
      gazeActive.current = false;
      gaze.stop();
      setCal(false); setStartCal(false);
      setOverlayStatus('Background eye tracking stopped from Android’s foreground notification.');
    });
    return () => { active = false; subscriptions.forEach((subscription) => subscription.remove()); };
  }, [android, refreshOverlayPermissions, gaze.stop]);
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
    const targetPackage = overlayFocus.current.packageName;
    if (overlayFocus.current.active && targetPackage) {
      if (['up', 'down', 'back', 'pause'].includes(name)) {
        try { await AndroidOverlay.select({ id: name, expectedPackage: targetPackage }); }
        catch (error) { setOverlayStatus(`The native action was rejected: ${error.message}`); }
      }
      return;
    }
    if (!native) { setStatus('Open the mobile app to browse.'); return; }
    try {
      if (name === 'back') await Browser.back({ expectedUrl: pageUrl });
      else await Browser.evaluate({ script: pageScript('scroll', { direction: name }), expectedUrl: pageUrl });
    } catch (e) { setStatus(e.message); }
  };
  actionRef.current = direct;
  let actions = [];
  if (overlayTarget) actions = [{ id: 'up', label: 'Scroll up' }, { id: 'down', label: 'Scroll down' }, { id: 'back', label: 'Back' }, { id: 'pause', label: 'Pause' }];
  else if (pending) actions = [...pending.options.map((value) => ({ id: `answer:${value}`, label: value })), { id: 'stop', label: 'Stop' }];
  else if (running) actions = [{ id: 'stop', label: 'Stop' }];
  else if (taskMenu) actions = [{ id: 'task:Summarize what is visible on this page.', label: 'Summarize page' }, { id: 'task:Find and open the search on this site.', label: 'Find search' }, { id: 'task:Describe the main action available on this page.', label: 'Main action' }, { id: 'menu-back', label: 'Back' }];
  else actions = [{ id: 'up', label: 'Scroll up' }, { id: 'down', label: 'Scroll down' }, { id: 'back', label: 'Go back' }, { id: 'ask', label: 'Ask Glance' }];
  useEffect(() => {
    if (!android || !overlayActive) return;
    void AndroidOverlay.update({
      lookingId: overlayTarget ? looking : null,
      armedId: overlayTarget ? armed : null,
      cameraActive: gaze.status === 'ready',
    }).catch((error) => {
      setOverlayActive(false); setOverlayTarget(null); setArmed(null); armedRef.current = null;
      void AndroidOverlay.hide().catch(() => {});
      setOverlayStatus(`Overlay update failed: ${error.message}`);
    });
  }, [android, overlayActive, overlayTarget, looking, armed, gaze.status]);
  const setupOverlay = async () => {
    const permissions = await refreshOverlayPermissions();
    if (!permissions) return;
    try {
      if (!permissions.overlayGranted) await AndroidOverlay.requestOverlayPermission();
      else if (!permissions.accessibilityEnabled) await AndroidOverlay.openAccessibilitySettings();
      setOverlayStatus('Return to Glance after changing Android settings, then refresh permission status.');
    } catch (error) { setOverlayStatus(`Could not open Android settings: ${error.message}`); }
  };
  const toggleOverlay = async () => {
    try {
      if (overlayActive) {
        await AndroidOverlay.hide();
        overlayFocus.current = { active: false, packageName: null };
        gazeActive.current = !document.hidden && gazeActive.current;
        setOverlayActive(false); setOverlayTarget(null); setOverlayStatus('Cross-app overlay stopped.');
        return;
      }
      const permissions = await refreshOverlayPermissions();
      if (!permissions?.overlayGranted) { setOverlayStatus('Allow Glance to display over other apps first.'); return; }
      overlayFocus.current = { active: true, packageName: null };
      await AndroidOverlay.show({ tiles: actions, lookingId: null, armedId: null, cameraActive: gaze.status === 'ready' });
      setOverlayActive(true); setOverlayStatus(permissions.accessibilityEnabled
        ? 'Overlay active. Glance will pause on app changes and ask before binding controls.'
        : 'Overlay visible; actions stay disabled until Android Accessibility integration is enabled.');
      setSettings(false);
    } catch (error) {
      overlayFocus.current = { active: false, packageName: null };
      setOverlayActive(false); setOverlayTarget(null); setOverlayStatus(`Could not start the overlay: ${error.message}`);
    }
  };
  return <main>
    <header><div><span className="eyemark">◉</span> <strong>Glance</strong></div><button className="plain" onClick={() => setSettings(true)}>Task & settings</button></header>
    <div className="address"><input aria-label="Web address" value={address} onChange={(e) => setAddress(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && visit()} /><button onClick={visit}>Go</button></div>
    <div className="browser" ref={slot} aria-label="In-app browser">{!native && <p>Mobile browser preview</p>}</div>
    <div className="message" role="status"><strong>{pending ? pending.question : status}</strong><span>{gaze.calibrated ? `Look at a tile; hold either eye for ${blinkMs} ms and release, twice to choose.` : 'Start eye tracking or tap a tile.'}</span></div>
    <div className="grid">{actions.map(({ id, label }) => <button key={id} data-gaze-action={id} className={'tile' + (looking === id ? ' looking' : '') + (armed === id ? ' armed' : '')} onClick={() => direct(id)}>{label}{armed === id && <small>Blink again to confirm</small>}</button>)}</div>
    <footer><button className="plain" onClick={() => { if (gaze.status === 'idle' || gaze.status === 'error') { setStartCal(true); void gaze.start(); } else setCal(true); }} disabled={gaze.status === 'loading'}>{gaze.status === 'loading' ? 'Starting camera…' : gaze.status === 'idle' || gaze.status === 'error' ? 'Start eye tracking' : 'Calibrate eyes'}</button>{gaze.status !== 'idle' && <button className="plain" onClick={() => { gaze.stop(); setCal(false); setStartCal(false); }}>Stop camera</button>}</footer>
    {settings && <div className="sheet" role="dialog" aria-modal="true" aria-label="Task and settings"><div className="sheet-head"><h1>Ask Glance</h1><button className="plain" onClick={() => setSettings(false)}>Close</button></div>
      <p>Start a task to share the current website address and screenshots with the model provider. Screenshots may contain private information. The camera stays on this device.</p>
      <label>Task<textarea rows="3" value={task} onChange={(e) => setTask(e.target.value)} placeholder="What would you like to do?" /></label>
      <label>Model provider<select value={provider} onChange={(e) => { setProvider(e.target.value); setKey(''); setModel(''); }}><option value="h">legacy provider</option><option value="openrouter">OpenRouter</option></select></label>
      <label>API key <span>(kept only until the app closes)</span><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label>
      <label>Model <span>(optional)</span><input value={model} onChange={(e) => setModel(e.target.value)} placeholder={provider === 'h' ? 'legacy-model-1' : 'openrouter/free'} /></label>
      <p>Approvals are required before the assistant clicks, types or navigates. Some websites do not accept automated input.</p>
      <label>Eye hold before release: {blinkMs} ms<input type="range" min="500" max="1500" step="100" value={blinkMs} onChange={(e) => { const value = Number(e.target.value); setBlinkMs(value); localStorage.setItem('glance.blinkHoldMs', String(value)); }} /></label>
      <p>Choose with either eye: hold and release once to arm, then repeat on the same control within 8 seconds to confirm.</p>
      {android && <section aria-label="Cross-app overlay setup">
        <h2>Cross-app overlay</h2>
        <p>Android can display Glance controls over other apps. Overlay permission is required. Accessibility integration is optional and is needed before Glance can verify or act on another app. Glance pauses and asks before binding controls when the foreground app changes. Once approved, only generic Scroll up, Scroll down, Back, and Pause controls are available; browser tasks and model-generated actions stay disabled.</p>
        <p>Overlay permission: {overlayPermissions ? (overlayPermissions.overlayGranted ? 'allowed' : 'not allowed') : 'checking'} · Accessibility integration: {overlayPermissions ? (overlayPermissions.accessibilityEnabled ? 'enabled' : 'not enabled') : 'checking'}</p>
        <div className="address">
          <button onClick={setupOverlay}>Set up Android permissions</button>
          <button onClick={() => void refreshOverlayPermissions()}>Refresh</button>
        </div>
        <button className="primary" onClick={() => void toggleOverlay()}>{overlayActive ? 'Stop cross-app overlay' : 'Start cross-app overlay'}</button>
        {overlayStatus && <p role="status">{overlayStatus}</p>}
      </section>}
      <button className="primary" onClick={() => startTask()} disabled={running}>Start task</button>
    </div>}
    <GazeCalibration gaze={gaze} active={cal} onDone={(result) => { setCal(false); if (result) setStatus(`Calibration ${result.quality}: ${result.hits}/${result.total} checks.`); }} />
    {pageUrl && <span className="sr-only">Current page: {pageUrl}</span>}
  </main>;
}
createRoot(document.getElementById('root')).render(<App />);
