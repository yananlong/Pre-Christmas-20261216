import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import { GazeCalibration, useGaze } from 'react-gaze-tracker';
import { httpsUrl, pageScript, runAgent } from './agent.js';
import { createAgentCore } from './agent-core.js';
import { headFocus } from './head-focus.js';
import { browseFocusAt, confirmAction, GazeScroll, overlayFocusAt, preBlinkAction } from './overlay-selection.js';
import { cameraErrorMessage } from './camera-errors.js';
import { missingProviderMessage, providerReady, resolveProvider } from './providers.js';
import { Onboarding } from './Onboarding.jsx';
import { TEMP_KEYS, tempModal } from '../../temp-keys.mjs';
import { VoiceGuideSettings, VoiceGuideWidget, initialGuide } from './VoiceGuide.jsx';
import { crossArea, gridLayout } from './grid-layout.js';
import { choiceAt, createWorkflowSession, hasWorkflow } from './workflows/shell.js';
import './style.css';

// Only the local app shell has this bridge. The separate browser view has none.
const Browser = registerPlugin('EyeNavBrowser');
const AndroidOverlay = registerPlugin('EyeNavOverlay');
const AndroidCamera = registerPlugin('EyeNavCamera');
const localAsset = (path) => new URL(path, document.baseURI).href;
globalThis.__REACT_GAZE_ASSETS__ = { wasm: localAsset('mediapipe/wasm'), faceModel: localAsset('mediapipe/face_landmarker.task') };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const waitForVisible = () => document.hidden ? new Promise((resolve) => {
  const finish = (visible) => { clearTimeout(timer); document.removeEventListener('visibilitychange', check); resolve(visible); };
  const check = () => { if (!document.hidden) finish(true); };
  const timer = setTimeout(() => finish(false), 30000);
  document.addEventListener('visibilitychange', check);
  check();
}) : Promise.resolve(true);

async function makeChat(target, messages, tools, signal) {
  if (!target?.url || !target.key || !target.model) {
    throw new Error(target?.kind === 'modal'
      ? 'Add your Modal API key, endpoint URL and model name.'
      : 'Add a model API key for this session.');
  }
  const data = { model: target.model, messages, tools, tool_choice: 'required', max_tokens: 2000 };
  if (target.thinking) data.chat_template_kwargs = { enable_thinking: true };
  const headers = { Authorization: `Bearer ${target.key}`, 'Content-Type': 'application/json' };
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw new DOMException('Stopped', 'AbortError');
    let response;
    try {
      response = await CapacitorHttp.post({ url: target.url, headers, data, connectTimeout: 15000, readTimeout: 120000 });
    } catch (error) {
      if (signal?.aborted || error?.name === 'AbortError') throw error;
      if (attempt < 4) { await wait(Math.min(30000, 4000 * 2 ** attempt)); continue; }
      throw new Error(`${target.name} unreachable. Check the API key and endpoint.`);
    }
    if (response.status >= 200 && response.status < 300) {
      const body = typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
      if (!body?.choices?.[0]?.message) throw new Error('The model returned no response.');
      return body.choices[0].message;
    }
    if ((response.status === 429 || response.status >= 500) && attempt < 4) {
      await wait(Math.min(30000, 4000 * 2 ** attempt));
      continue;
    }
    throw new Error(`${target.name} request failed (HTTP ${response.status}). Check your key, model and quota.`);
  }
}

function App() {
  const native = Capacitor.isNativePlatform();
  const android = Capacitor.getPlatform() === 'android';
  const [address, setAddress] = useState('https://www.wikipedia.org/');
  const [pageUrl, setPageUrl] = useState('');
  const [status, setStatus] = useState('Ready');
  const [settings, setSettings] = useState(false);
  const [provider, setProvider] = useState('h');
  const [key, setKey] = useState(TEMP_KEYS.vision); // session only; never saved in page storage (temporary hard-coded default)
  const [model, setModel] = useState('');
  const [modalKey, setModalKey] = useState(tempModal().modalKey || ''); // session only, same as the vision model key
  const [modalUrl, setModalUrl] = useState(tempModal().modalUrl || '');
  const [modalModel, setModalModel] = useState(tempModal().modalModel || '');
  const credentials = { provider, key, model, modalKey, modalUrl, modalModel };
  const [guide, setGuide] = useState(initialGuide); // Fish key is session only, like the model keys
  const [task, setTask] = useState('');
  const [taskMenu, setTaskMenu] = useState(false);
  const [running, setRunning] = useState(false);
  const [pending, setPending] = useState(null);
  const [cal, setCal] = useState(false);
  const [setupStep, setSetupStep] = useState(() => localStorage.getItem('eyenav.eyeSetupCompleted') ? null : 'welcome');
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraIssue, setCameraIssue] = useState('');
  const [armed, setArmed] = useState(null);
  const [looking, setLooking] = useState(null);
  const [overlayPermissions, setOverlayPermissions] = useState(null);
  const [overlayActive, setOverlayActive] = useState(false);
  const [overlayTarget, setOverlayTarget] = useState(null);
  const [overlayPending, setOverlayPending] = useState(null);
  const [overlayMode, setOverlayMode] = useState('paused');
  const [overlayStatus, setOverlayStatus] = useState('');
  const [headEnabled, setHeadEnabled] = useState(false);
  const [blinkMs, setBlinkMs] = useState(() => {
    const stored = Number(localStorage.getItem('eyenav.blinkHoldMs'));
    return Number.isFinite(stored) && stored >= 500 && stored <= 1500 ? stored : 700;
  });
  const slot = useRef(null), pendingRef = useRef(null), controller = useRef(null), runningRef = useRef(false), coreRef = useRef(null);
  const picks = useRef([]), lookingRef = useRef(null), armedRef = useRef(null), actionRef = useRef(() => {}), gazeActive = useRef(true);
  const scrollGate = useRef(new GazeScroll());
  const workflow = useRef({ session: null, choices: [] }); // app-specific choices for the approved app (Instagram, Deliveroo)
  const headState = useRef({ enabled: false, anchor: null });
  const updateHeadState = useCallback((enabled) => {
    headState.current = { enabled: !!enabled, anchor: null };
    picks.current = []; scrollGate.current.reset(); armedRef.current = null; setArmed(null); setHeadEnabled(!!enabled);
  }, []);
  const overlayFocus = useRef({ active: false, packageName: null, pendingPackage: null, mode: 'paused' });
  const stopWorkflow = useCallback(async () => {
    const { session } = workflow.current;
    workflow.current = { session: null, choices: [] };
    if (session) await session.stop().catch(() => {});
  }, []);
  const startWorkflow = useCallback(async (packageName) => {
    const session = createWorkflowSession(packageName, AndroidOverlay);
    if (!session) return;
    workflow.current = { session, choices: [] };
    session.onChange(({ choices }) => {
      if (workflow.current.session !== session) return;
      const changed = choices.join('|') !== workflow.current.choices.join('|');
      workflow.current.choices = choices;
      if (changed) { picks.current = []; armedRef.current = null; setArmed(null); lookingRef.current = null; setLooking(null); }
    });
    const result = await session.start().catch((error) => ({ status: 'error', reason: error.message }));
    if (workflow.current.session !== session) return;
    if (result?.status === 'error' || result?.status === 'blocked' || result?.status === 'stopped') {
      setOverlayStatus(`App actions are unavailable: ${result.reason || result.status}. Scrolling still works.`);
    }
  }, []);
  const overlayLifecycle = useRef({ active: false, calibrated: false });
  const screenOrientation = useRef(innerWidth > innerHeight);
  const permissionPending = useRef(false);
  const cameraAttempt = useRef(0);
  const setupRef = useRef(setupStep);
  setupRef.current = setupStep;
  overlayFocus.current = { active: android && overlayActive, packageName: overlayTarget?.packageName ?? null, pendingPackage: overlayPending, mode: overlayMode };
  const onGaze = useCallback(({ fx, fy, head }) => {
    if (!gazeActive.current) { picks.current = []; scrollGate.current.reset(); headState.current.anchor = null; return; }
    ({ x: fx, y: fy } = headFocus(fx, fy, head, headState.current));
    const now = performance.now();
    let id = null;
    if (setupRef.current === 'practice') {
      id = fx >= 0.5 && fy >= 0.5 ? 'practice' : null;
    } else if (setupRef.current) {
      id = null;
    } else if (overlayFocus.current.active && overlayFocus.current.pendingPackage) {
      scrollGate.current.reset();
      id = overlayFocusAt(fx, fy, true);
    } else if (overlayFocus.current.active && overlayFocus.current.packageName && overlayFocus.current.mode === 'browsing' && workflow.current.session && workflow.current.choices.length) {
      // App workflow choices are on the overlay: gaze picks a tile, the top/bottom centre edge scrolls.
      id = choiceAt(fx, fy, workflow.current.choices);
      const direction = scrollGate.current.step(now, fx, fy, true);
      const session = workflow.current.session;
      if (direction) void session.scroll(direction).catch((error) => setOverlayStatus(`Scroll was not sent: ${error.message}`));
    } else if (overlayFocus.current.active && overlayFocus.current.packageName) {
      if (overlayFocus.current.mode === 'browsing') {
        id = browseFocusAt(fx, fy);
        const direction = scrollGate.current.step(now, fx, fy, true);
        if (direction) {
          const expectedPackage = overlayFocus.current.packageName;
          void AndroidOverlay.scrollGaze({ direction, expectedPackage }).catch((error) => {
            setOverlayStatus(`Scroll was not sent: ${error.message}`);
          });
        }
      } else {
        scrollGate.current.reset();
        id = overlayFocus.current.mode === 'choices' ? overlayFocusAt(fx, fy, false) : null;
      }
    } else {
      // No overlay, or an overlay with no external app approved or pending: the app screen's own buttons.
      const buttons = Array.from(document.querySelectorAll('[data-gaze-action]'));
      const x = fx * innerWidth, y = fy * innerHeight;
      const hit = buttons.find((button) => {
        const r = button.getBoundingClientRect();
        return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
      });
      id = hit?.dataset.gazeAction ?? null;
    }
    lookingRef.current = id;
    setLooking((old) => old === id ? old : id);
    picks.current.push({ t: now, id });
    while (picks.current.length && picks.current[0].t < now - 1600) picks.current.shift();
  }, []);
  const gaze = useGaze({ onGaze, soundStyle: 'pick', longBlinkMs: blinkMs, selectOnRelease: true,
    onBlink: () => scrollGate.current.reset(), onSelect: (_cell, startedAt) => {
    scrollGate.current.reset();
    if (!gazeActive.current) return;
    const now = performance.now();
    const blinkStart = startedAt ?? now;
    const id = preBlinkAction(picks.current, blinkStart);
    if (!id) return;
    const result = confirmAction(armedRef.current, id, now);
    armedRef.current = result.armed;
    setArmed(result.armed?.id ?? null);
    if (result.confirmed) {
      actionRef.current(id);
    }
  } });
  gazeActive.current = !settings && !cal && (setupStep
    ? setupStep === 'practice' && !document.hidden && gaze.calibrated
    : android && overlayActive && (overlayTarget?.packageName || overlayPending) ? gaze.calibrated : !document.hidden);
  const cameraRunning = gaze.status === 'ready' || gaze.status === 'tracking';
  overlayLifecycle.current = { active: overlayActive, calibrated: gaze.calibrated };
  useEffect(() => {
    if (!gaze.face.found) { headState.current.anchor = null; scrollGate.current.reset(); picks.current = []; armedRef.current = null; setArmed(null); }
  }, [gaze.face.found]);
  useEffect(() => {
    const onResize = () => {
      const landscape = innerWidth > innerHeight;
      if (landscape === screenOrientation.current) return;
      screenOrientation.current = landscape;
      if (permissionPending.current) return;
      scrollGate.current.reset();
      if (setupRef.current && setupRef.current !== 'welcome' && setupRef.current !== 'done') {
        cameraAttempt.current++; setCameraStarting(false); gaze.stop(); setCal(false);
        setCameraIssue('Screen orientation changed. Turn on the camera to calibrate for this position.');
        setSetupStep('camera');
      } else if (overlayLifecycle.current.calibrated) {
        gaze.stop(); setCal(false); setStatus('Screen orientation changed. Set up eye tracking again before using gaze.');
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [gaze.stop]);
  useEffect(() => { armedRef.current = null; setArmed(null); picks.current = []; }, [settings, cal, pending, running, setupStep]);
  const refreshOverlayPermissions = useCallback(async () => {
    if (!android) return null;
    try {
      const permissions = await AndroidOverlay.getPermissions();
      setOverlayPermissions(permissions);
      updateHeadState(permissions.headMotionEnabled);
      return permissions;
    } catch (error) {
      setOverlayStatus(`Overlay permission status unavailable: ${error.message}`);
      return null;
    }
  }, [android, updateHeadState]);
  useEffect(() => {
    if (setupStep === 'camera' && (gaze.status === 'ready' || gaze.status === 'tracking')) {
      setCameraIssue(''); setSetupStep('position');
    } else if (setupStep && gaze.status === 'error') {
      setCal(false); setCameraIssue(cameraErrorMessage(gaze.error)); setSetupStep('camera');
    }
  }, [setupStep, gaze.status, gaze.error]);
  useEffect(() => {
    if (setupStep !== 'position' || !gaze.face.found || cal) return;
    const timer = setTimeout(() => setCal(true), 1600);
    return () => clearTimeout(timer);
  }, [setupStep, gaze.face.found, cal]);
  useEffect(() => {
    const suspend = (keepCamera = false) => {
      // Android's permission dialog can temporarily hide the activity while
      // camera access is being requested; do not cancel the setup it belongs to.
      if (permissionPending.current) return;
      controller.current?.abort();
      coreRef.current?.cancel();
      pendingRef.current?.resolve(null); pendingRef.current = null; setPending(null); setCal(false);
      if (setupRef.current && setupRef.current !== 'done') {
        cameraAttempt.current++; setCameraStarting(false); keepCamera = false;
        setCameraIssue('Eye setup paused. Turn on the camera to continue.'); setSetupStep('camera');
      }
      if (!keepCamera) gaze.stop();
    };
    const onVisibility = () => {
      if (document.hidden) suspend(android && overlayLifecycle.current.active && overlayLifecycle.current.calibrated);
      else if (android) void refreshOverlayPermissions();
    };
    document.addEventListener('visibilitychange', onVisibility);
    let active = true; let subscription;
    if (native) Browser.addListener('suspend', () => suspend(android && overlayLifecycle.current.active && overlayLifecycle.current.calibrated)).then((item) => { if (active) subscription = item; else item.remove(); });
    return () => {
      active = false; document.removeEventListener('visibilitychange', onVisibility); subscription?.remove();
      controller.current?.abort(); coreRef.current?.cancel(); pendingRef.current?.resolve(null); pendingRef.current = null; gaze.stop();
    };
  }, [native, android, refreshOverlayPermissions, gaze.stop]);

  const startCameraForCalibration = async () => {
    const attempt = ++cameraAttempt.current;
    setCameraStarting(true);
    setCameraIssue('');
    try {
      if (android) {
        permissionPending.current = true;
        const permission = await AndroidCamera.request();
        if (attempt !== cameraAttempt.current) return;
        if (!permission.granted) {
          setCameraIssue('Camera access was not allowed. Allow Camera for Wink Wink, Nudge Nudge in Android app settings, then try again.');
          return;
        }
        if (!(await waitForVisible()) || attempt !== cameraAttempt.current) {
          if (attempt === cameraAttempt.current) setCameraIssue('Return to Wink Wink, Nudge Nudge, then start eye tracking again.');
          return;
        }
        permissionPending.current = false;
      }
      await gaze.start();
    } catch { if (attempt === cameraAttempt.current) setCameraIssue('Android could not request camera access. Check app settings and try again.'); }
    finally { if (attempt === cameraAttempt.current) { permissionPending.current = false; setCameraStarting(false); } }
  };

  const placeBrowser = useCallback(async () => {
    if (!native || !slot.current) return;
    const r = slot.current.getBoundingClientRect();
    const visible = !settings && !cal && !setupStep && r.width > 10 && r.height > 10;
    try { await Browser.frame({ x: r.left, y: r.top, width: r.width, height: r.height, visible }); }
    catch (e) { setStatus(`Browser unavailable: ${e.message}`); }
  }, [native, settings, cal, setupStep]);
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
      void stopWorkflow();
      overlayFocus.current = { active: false, packageName: null, pendingPackage: null, mode: 'paused' };
      scrollGate.current.reset(); setOverlayMode('paused');
      gazeActive.current = !document.hidden && gazeActive.current;
      setOverlayActive(false); setOverlayTarget(null); setOverlayPending(null); setOverlayStatus('The cross-app overlay was closed.');
    });
    void listen('targetChanged', ({ appName, toPackage }) => {
      void stopWorkflow();
      overlayFocus.current = { active: true, packageName: null, pendingPackage: toPackage || null, mode: 'paused' };
      scrollGate.current.reset(); setOverlayMode('paused');
      // Only an external app waiting for consent pauses gaze; back in the app it is recomputed per render.
      if (toPackage) gazeActive.current = false;
      controller.current?.abort(); coreRef.current?.cancel();
      pendingRef.current?.resolve(null); pendingRef.current = null; setPending(null); setRunning(false); runningRef.current = false;
      picks.current = []; armedRef.current = null; setArmed(null); lookingRef.current = null; setLooking(null);
      setOverlayActive(true);
      setOverlayTarget(null); setOverlayPending(toPackage || null);
      setOverlayStatus(toPackage
        ? `Switched to ${appName || 'another app'}; controls are paused until you approve that app in the overlay.`
        : 'Back in Wink Wink, Nudge Nudge. Open another app and it will ask before using it.');
    });
    void listen('targetApproved', ({ appName, packageName }) => {
      void stopWorkflow().then(() => { if (packageName && hasWorkflow(packageName)) return startWorkflow(packageName); });
      overlayFocus.current = { active: true, packageName: packageName || null, pendingPackage: null, mode: 'browsing' };
      scrollGate.current.reset(); setOverlayMode('browsing');
      setOverlayActive(true);
      setOverlayPending(null);
      setOverlayTarget(packageName ? { appName: appName || packageName, packageName } : null);
      picks.current = []; armedRef.current = null; setArmed(null); lookingRef.current = null; setLooking(null);
      setOverlayStatus(`${appName || 'App'} approved. Browsing mode: look at top or bottom centre to scroll; return to centre before repeating.`);
    });
    void listen('targetDeclined', ({ appName }) => {
      void stopWorkflow();
      overlayFocus.current = { active: true, packageName: null, pendingPackage: null, mode: 'paused' };
      scrollGate.current.reset(); setOverlayMode('paused');
      gazeActive.current = false;
      gaze.stop(); setCal(false);
      setOverlayActive(true);
      setOverlayTarget(null); setOverlayPending(null);
      setOverlayStatus(`${appName || 'App'} declined. The overlay remains paused.`);
    });
    void listen('targetUnverified', ({ reason }) => {
      void stopWorkflow();
      overlayFocus.current = { active: true, packageName: null, pendingPackage: null, mode: 'paused' };
      scrollGate.current.reset(); setOverlayMode('paused');
      gazeActive.current = false;
      gaze.stop(); setCal(false);
      setOverlayActive(true);
      setOverlayTarget(null); setOverlayPending(null); setOverlayStatus(`Overlay actions are paused: ${reason || 'the foreground app could not be verified'}.`);
    });
    void listen('cameraUnavailable', ({ reason, message }) => {
      gazeActive.current = false;
      gaze.stop();
      setCal(false);
      setOverlayStatus(`Background eye tracking could not start: ${message || reason || 'Android did not grant camera foreground access'}.`);
    });
    void listen('cameraStopped', () => {
      gazeActive.current = false;
      gaze.stop();
      setCal(false);
      setOverlayStatus('Background eye tracking stopped from Android’s foreground notification.');
    });
    void listen('headMotionChanged', ({ enabled }) => updateHeadState(enabled));
    void listen('modeChanged', ({ mode, packageName }) => {
      if (!packageName || packageName !== overlayFocus.current.packageName || overlayFocus.current.pendingPackage) return;
      overlayFocus.current = { ...overlayFocus.current, mode };
      scrollGate.current.reset(); picks.current = []; armedRef.current = null; setArmed(null); setLooking(null); setOverlayMode(mode);
    });
    void listen('sessionPaused', () => {
      void stopWorkflow();
      overlayFocus.current = { active: true, packageName: null, pendingPackage: null, mode: 'paused' };
      scrollGate.current.reset(); gaze.stop(); setOverlayTarget(null); setOverlayPending(null); setOverlayMode('paused');
      setOverlayStatus('Session paused. Return to Wink Wink, Nudge Nudge to start a new session or stop it from the notification.');
    });
    return () => { active = false; subscriptions.forEach((subscription) => subscription.remove()); void stopWorkflow(); };
  }, [android, refreshOverlayPermissions, gaze.stop, updateHeadState, stopWorkflow, startWorkflow]);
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
    if (!providerReady(credentials)) { setTask(requestedTask); setStatus(missingProviderMessage(credentials)); setSettings(true); return; }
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
        chat: (messages, tools) => makeChat(resolveProvider(credentials), messages, tools, abort.signal),
        confirm: async (question) => (await ask(question, ['Yes', 'No'])) === 'Yes',
        ask: async (question, options) => await ask(question, options),
      });
      setStatus(outcome);
    } catch (e) { setStatus(e.name === 'AbortError' ? 'Stopped.' : e.message); }
    finally { core?.cancel(); if (coreRef.current === core) coreRef.current = null; pendingRef.current = null; setPending(null); runningRef.current = false; setRunning(false); controller.current = null; }
  };
  const direct = async (name, inApp = false) => {
    if (name === 'practice' && setupRef.current === 'practice') { setSetupStep('done'); return; }
    if (name === 'head') {
      const enabled = !headState.current.enabled;
      if (android) {
        try { await AndroidOverlay.setHeadMotion({ enabled }); }
        catch (error) { setOverlayStatus(`Could not change head motion: ${error.message}`); }
      } else updateHeadState(enabled);
      return;
    }
    const pendingPackage = overlayFocus.current.pendingPackage;
    if (!inApp && overlayFocus.current.active && pendingPackage) {
      try {
        if (name === 'stop') await AndroidOverlay.hide();
        else if (name === 'approve' || name === 'decline') await AndroidOverlay.selectPrompt({ id: name, expectedPackage: pendingPackage });
      } catch (error) { setOverlayStatus(`The consent choice was rejected: ${error.message}`); }
      return;
    }
    if (name.startsWith('answer:')) return respond(name.slice(7));
    if (name === 'ask') { setTaskMenu(true); return; }
    if (name === 'menu-back') { setTaskMenu(false); return; }
    if (name.startsWith('task:')) { await startTask(name.slice(5)); return; }
    const targetPackage = overlayFocus.current.packageName;
    const wf = workflow.current;
    if (!inApp && overlayFocus.current.active && targetPackage && wf.session && wf.choices.includes(name)) {
      try {
        const result = await wf.session.select(name);
        if (result?.status && result.status !== 'ok') setOverlayStatus(result.reason || `The choice was not sent (${result.status}).`);
      } catch (error) { setOverlayStatus(`The choice was rejected: ${error.message}`); }
      return;
    }
    if (!inApp && overlayFocus.current.active && targetPackage) {
      if (['up', 'down', 'controls', 'back', 'pause', 'close'].includes(name)) {
        try { await AndroidOverlay.select({ id: name, expectedPackage: targetPackage }); }
        catch (error) { setOverlayStatus(`The native action was rejected: ${error.message}`); }
      }
      return;
    }
    if (name === 'stop') return stop();
    if (!native) { setStatus('Open the mobile app to browse.'); return; }
    try {
      if (name === 'back') await Browser.back({ expectedUrl: pageUrl });
      else await Browser.evaluate({ script: pageScript('scroll', { direction: name }), expectedUrl: pageUrl });
    } catch (e) { setStatus(e.message); }
  };
  actionRef.current = direct;
  const tapControl = async (id) => {
    const focus = overlayFocus.current;
    if (!focus.active || id === 'head') return direct(id);
    // Only an approved external app sends taps to the native layer.
    if (focus.packageName) {
      try { await AndroidOverlay.tap({ id, expectedPackage: focus.packageName }); }
      catch (error) { setOverlayStatus(`The native control was rejected: ${error.message}`); }
      return;
    }
    // A consent prompt is answered only by approve/decline; nothing else acts meanwhile.
    if (focus.pendingPackage) return direct(id);
    return direct(id, true); // no external app: the app screen behaves as with no overlay
  };
  let actions = [];
  if (overlayTarget) actions = overlayMode === 'browsing' ? [{ id: 'up', label: 'Scroll up' }, { id: 'back', label: 'Back' }, { id: 'down', label: 'Scroll down' }, { id: 'controls', label: 'Controls' }] :
    [{ id: 'back', label: 'Back' }, { id: 'head', label: `Head motion ${headEnabled ? 'On' : 'Off'}` }, { id: 'pause', label: 'Pause' }, { id: 'close', label: 'Close controls' }];
  else if (pending) actions = [...pending.options.map((value) => ({ id: `answer:${value}`, label: value })), { id: 'stop', label: 'Stop' }];
  else if (running) actions = [{ id: 'stop', label: 'Stop' }];
  else if (taskMenu) actions = [{ id: 'task:Summarize what is visible on this page.', label: 'Summarize page' }, { id: 'task:Find and open the search on this site.', label: 'Find search' }, { id: 'task:Describe the main action available on this page.', label: 'Main action' }, { id: 'menu-back', label: 'Back' }];
  else actions = [{ id: 'up', label: 'Scroll up' }, { id: 'down', label: 'Scroll down' }, { id: 'back', label: 'Go back' }, { id: 'ask', label: 'Ask Wink Wink, Nudge Nudge' }];
  const cross = gridLayout(actions.map((a) => a.id)) === 'cross';
  useEffect(() => {
    if (!android || !overlayActive) return;
    void AndroidOverlay.update({
      lookingId: overlayTarget || overlayPending ? looking : null,
      armedId: overlayTarget || overlayPending ? armed : null,
      cameraActive: cameraRunning,
    }).catch((error) => {
      setOverlayActive(false); setOverlayTarget(null); setArmed(null); armedRef.current = null;
      void AndroidOverlay.hide().catch(() => {});
      setOverlayStatus(`Overlay update failed: ${error.message}`);
    });
  }, [android, overlayActive, overlayTarget, overlayPending, looking, armed, cameraRunning]);
  const setupOverlay = async () => {
    const permissions = await refreshOverlayPermissions();
    if (!permissions) return;
    try {
      if (!permissions.overlayGranted) await AndroidOverlay.requestOverlayPermission();
      else if (!permissions.accessibilityEnabled) await AndroidOverlay.openAccessibilitySettings();
      setOverlayStatus('Return to Wink Wink, Nudge Nudge after changing Android settings, then refresh permission status.');
    } catch (error) { setOverlayStatus(`Could not open Android settings: ${error.message}`); }
  };
  const toggleOverlay = async () => {
    try {
      if (overlayActive) {
        await AndroidOverlay.hide();
        overlayFocus.current = { active: false, packageName: null, pendingPackage: null, mode: 'paused' }; setOverlayMode('paused');
        gazeActive.current = !document.hidden && gazeActive.current;
        setOverlayActive(false); setOverlayTarget(null); setOverlayPending(null); setOverlayStatus('Cross-app overlay stopped.');
        return;
      }
      const permissions = await refreshOverlayPermissions();
      if (!permissions?.overlayGranted) { setOverlayStatus('Allow Wink Wink, Nudge Nudge to display over other apps first.'); return; }
      overlayFocus.current = { active: true, packageName: null, pendingPackage: null, mode: 'paused' }; setOverlayMode('paused');
      await AndroidOverlay.show({ tiles: actions, lookingId: null, armedId: null, cameraActive: cameraRunning });
      setOverlayActive(true); setOverlayStatus(permissions.accessibilityEnabled
        ? 'Overlay active. Wink Wink, Nudge Nudge will pause on app changes and ask before binding controls.'
        : 'Overlay visible; actions stay disabled until Android Accessibility integration is enabled.');
      setSettings(false);
    } catch (error) {
      overlayFocus.current = { active: false, packageName: null, pendingPackage: null, mode: 'paused' }; setOverlayMode('paused');
      setOverlayActive(false); setOverlayTarget(null); setOverlayPending(null); setOverlayStatus(`Could not start the overlay: ${error.message}`);
    }
  };
  const openEyeSetup = () => {
    controller.current?.abort(); coreRef.current?.cancel();
    pendingRef.current?.resolve(null); pendingRef.current = null; setPending(null);
    if (android && overlayActive) void AndroidOverlay.hide();
    setSettings(false); setCal(false); setCameraIssue(''); setSetupStep('welcome');
  };
  const leaveEyeSetup = (stopCamera) => {
    cameraAttempt.current++; permissionPending.current = false; setCameraStarting(false);
    if (stopCamera) gaze.stop();
    setCal(false); setSetupStep(null); setCameraIssue('');
    localStorage.setItem('eyenav.eyeSetupCompleted', 'yes');
  };
  return <main>
    <header><div><span className="eyemark">◉</span> <strong>Wink Wink, Nudge Nudge</strong></div><button className="plain" data-gaze-action="back" onClick={() => tapControl('back')}>Back</button><button className="plain" data-gaze-action="head" onClick={() => tapControl('head')}>Head motion {headEnabled ? 'On' : 'Off'}</button><button className="plain" onClick={() => setSettings(true)}>Task & settings</button></header>
    <div className="address"><input aria-label="Web address" value={address} onChange={(e) => setAddress(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && visit()} /><button onClick={visit}>Go</button></div>
    <div className="browser" ref={slot} aria-label="In-app browser">{!native && <p>Mobile browser preview</p>}</div>
    <div className="message" role="status"><strong>{pending ? pending.question : status}</strong><span>{gaze.calibrated ? `Look at a tile; hold either eye for ${blinkMs} ms and release, twice to choose.` : 'Start eye tracking or tap a tile.'}</span></div>
    <div className={'grid' + (cross ? ' cross' : '')}>{actions.map(({ id, label }) => <button key={id} data-gaze-action={id} style={cross ? { gridArea: crossArea(id) } : undefined} className={'tile' + (looking === id ? ' looking' : '') + (armed === id ? ' armed' : '')} onClick={() => tapControl(id)}>{label}{armed === id && <small>Blink again to confirm</small>}</button>)}</div>
    {guide.on && <VoiceGuideWidget guide={guide} onError={setStatus} />}
    <footer><button className="plain" onClick={openEyeSetup}>{gaze.calibrated ? 'Recalibrate eyes' : 'Set up eye tracking'}</button>{gaze.status !== 'idle' && <button className="plain" onClick={() => { gaze.stop(); setCal(false); }}>Stop camera</button>}</footer>
    {settings && <div className="sheet" role="dialog" aria-modal="true" aria-label="Task and settings"><div className="sheet-head"><h1>Ask Wink Wink, Nudge Nudge</h1><button className="plain" onClick={() => setSettings(false)}>Close</button></div>
      <p>Start a task to share the current website address and screenshots with the model provider. Screenshots may contain private information. The camera stays on this device.</p>
      <label>Task<textarea rows="3" value={task} onChange={(e) => setTask(e.target.value)} placeholder="What would you like to do?" /></label>
      <label>Model provider<select value={provider} onChange={(e) => {
        const next = e.target.value;
        if (next !== 'modal' && provider !== 'modal' && next !== provider) { setKey(next === 'h' ? TEMP_KEYS.vision : ''); setModel(''); }
        setProvider(next);
      }}><option value="h">Vision model</option><option value="modal">Modal</option><option value="openrouter">OpenRouter</option></select></label>
      <p>A Modal API key replaces the vision model key. Fill in the key, an https endpoint and a model name, and tasks run on Modal even if a vision model key is also filled in. Clear the Modal key to use the vision model. OpenRouter is separate. Keys stay in memory until the app closes.</p>
      {provider !== 'modal' && <>
        <label>{provider === 'openrouter' ? 'OpenRouter' : 'Vision model'} API key <span>(kept only until the app closes)</span><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label>
        <label>Model <span>(optional)</span><input value={model} onChange={(e) => setModel(e.target.value)} placeholder={provider === 'h' ? 'holo3-1-35b-a3b' : 'openrouter/free'} /></label>
      </>}
      <label>Modal API key <span>(wk-….ws-…, kept only until the app closes)</span><input type="password" autoComplete="off" value={modalKey} onChange={(e) => setModalKey(e.target.value)} /></label>
      <label>Modal endpoint URL<input type="url" autoComplete="off" value={modalUrl} onChange={(e) => setModalUrl(e.target.value)} placeholder="https://your-model.us-west.modal.direct" /></label>
      <label>Modal model<input autoComplete="off" value={modalModel} onChange={(e) => setModalModel(e.target.value)} placeholder="model id from the Modal dashboard" /></label>
      <p>Approvals are required before the assistant clicks, types or navigates. Some websites do not accept automated input.</p>
      <button onClick={() => direct('head')}>Head motion {headEnabled ? 'On' : 'Off'}</button><p>Optional head movement helps steer focus. Turning it on or off does not select or navigate; gaze and eye selection remain available in either mode.</p>
      <VoiceGuideSettings guide={guide} setGuide={setGuide} />
      <button onClick={openEyeSetup}>Replay eye setup</button>
      <label>Eye hold before release: {blinkMs} ms<input type="range" min="500" max="1500" step="100" value={blinkMs} onChange={(e) => { const value = Number(e.target.value); setBlinkMs(value); localStorage.setItem('eyenav.blinkHoldMs', String(value)); }} /></label>
      <p>Choose with either eye: hold and release once to arm, then repeat on the same control within 8 seconds to confirm.</p>
      {android && <section aria-label="Cross-app overlay setup">
        <h2>Cross-app overlay</h2>
        <p>Android can display Wink Wink, Nudge Nudge controls over other apps. Overlay permission is required. Optional Accessibility integration is needed for app detection and cross-app gestures. Wink Wink, Nudge Nudge pauses and asks when a window event reports an app change; Android can delay or miss those events. Browsing is a cross: Scroll up at the top, Scroll down at the bottom (look there to scroll), Back on the left and Controls on the right. Open Controls for Back, Head motion, Pause or Close; scrolling is suspended while choices are open. Stop here or from the Android notification. Cross-app content is not captured.</p>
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
    <Onboarding step={cal ? null : setupStep} gaze={gaze} issue={cameraIssue} starting={cameraStarting} looking={looking} armed={armed} blinkMs={blinkMs}
      onBegin={() => setSetupStep(cameraRunning ? 'position' : 'camera')} onCamera={() => void startCameraForCalibration()}
      onSettings={android ? () => void AndroidCamera.openSettings() : null} onLater={() => leaveEyeSetup(true)}
      onSkipPractice={() => setSetupStep('done')} onDone={() => leaveEyeSetup(false)} />
    <GazeCalibration gaze={gaze} active={cal} autoStart phone onCancel={() => { gaze.stop(); setCal(false); setCameraIssue('Calibration stopped. Turn on the camera to try again.'); setSetupStep('camera'); }}
      onDone={(result) => { setCal(false); if (result) { setStatus(`Calibration ${result.quality}: ${result.hits}/${result.total} checks.`); setSetupStep('practice'); } }} />
    {pageUrl && <span className="sr-only">Current page: {pageUrl}</span>}
  </main>;
}
createRoot(document.getElementById('root')).render(<App />);
