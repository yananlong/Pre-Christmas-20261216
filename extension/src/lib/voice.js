// Mistral Voxtral: speak() narrates (TTS), record() is push-to-talk dictation (STT).
// Without a Mistral key only the two pre-rendered onboarding lines play; there is no browser-voice fallback.
import { loadSettings } from "./storage.js";
import { PRERENDERED } from "./lines.js";

const API = "https://api.mistral.ai/v1";
let audio = null;
let token = 0;
const cache = new Map(); // text -> object URL, so repeated prompts play instantly

export function stopSpeaking() {
  token++;
  audio?.pause(); audio = null;
}

/** Speak `text` unless muted. Resolves when playback ends (or right away if muted / interrupted). */
export async function speak(text) {
  const s = await loadSettings();
  stopSpeaking();
  if (s.muted || !text) return;
  const mine = ++token;
  try {
    // Lines spoken before a key exists ship as pre-rendered Voxtral audio.
    const pre = Object.entries(PRERENDERED).find(([, t]) => t === text)?.[0];
    if (!s.mistralKey && !pre) return; // never fall back to a non-Voxtral voice
    let url = s.mistralKey ? cache.get(text) : chrome.runtime.getURL(`voice/${pre}.mp3`);
    if (!url) {
      const r = await fetch(`${API}/audio/speech`, {
        method: "POST",
        headers: { Authorization: `Bearer ${s.mistralKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model: s.ttsModel, input: text.slice(0, 2000), voice_id: s.voice, response_format: "mp3" }),
      });
      if (!r.ok) throw new Error(`Voxtral TTS ${r.status}`);
      const { audio_data } = await r.json();
      const bytes = Uint8Array.from(atob(audio_data), (c) => c.charCodeAt(0));
      url = URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" }));
      cache.set(text, url);
    }
    if (mine !== token) return;
    audio = new Audio(url);
    await audio.play();
    await new Promise((res) => { audio.onended = res; audio.onerror = res; audio.onpause = res; });
  } catch {
    // Autoplay blocked or Voxtral unreachable: stay silent (the text is on screen) rather than use another voice.
  }
}

/** A short synthesised cue (no speech, so the mic never hears the narrator). */
export function cue(kind) {
  try {
    const ctx = new AudioContext();
    const notes = { start: [660, 880], done: [880, 660], error: [220, 180], tick: [740] }[kind] || [660];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "sine"; o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.07;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      o.start(t); o.stop(t + 0.1);
    });
    setTimeout(() => ctx.close().catch(() => {}), 600);
  } catch { /* no audio */ }
}

const MIC = { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true, sampleRate: { ideal: 16000 } };
const pickMime = () => ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm"].find((m) => MediaRecorder.isTypeSupported?.(m));

/** Send a clip to Voxtral. `hints` are words/phrases (page, action names) that bias spelling. */
export async function transcribe(blob, s, hints = []) {
  const send = async (extra) => {
    const form = new FormData();
    form.set("model", s.sttModel);
    form.set("file", blob, blob.type.includes("ogg") ? "speech.ogg" : "speech.webm");
    for (const [k, v] of Object.entries(extra)) form.set(k, v);
    return fetch(`${API}/audio/transcriptions`, { method: "POST", headers: { Authorization: `Bearer ${s.mistralKey}` }, body: form });
  };
  const extra = { temperature: "0" };
  if (s.sttLang) extra.language = s.sttLang;
  const bias = [...new Set(hints.flatMap((h) => String(h).match(/[\p{L}\p{N}][\p{L}\p{N}.'-]{2,}/gu) || []))].slice(0, 60);
  let r = await send(bias.length ? { ...extra, context_bias: bias.join(",") } : extra);
  if (!r.ok && r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 429) r = await send({}); // an optional field was rejected
  if (!r.ok) throw new Error(`Voxtral STT ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const text = ((await r.json()).text || "").replace(/\s+/g, " ").trim();
  return /[\p{L}\p{N}]{2}/u.test(text) ? text : ""; // only punctuation / noise → nothing
}

/**
 * Hands-free dictation for the triple-blink gesture. Opens the mic, plays a cue once it is really
 * recording (so the first word is never clipped), detects when you start and stop speaking, then
 * transcribes. Returns { done: Promise<string>, stop(), cancel() }.
 *   onLevel(0..1)  live mic level for the on-page meter
 *   hints          words that bias the transcript (page name, action titles)
 */
export async function listen({ onLevel, onPhase, hints = [], maxMs = 25_000, noSpeechMs = 9_000, silenceMs = 1400 } = {}) {
  const s = await loadSettings();
  if (!s.mistralKey) throw new Error("Add a Mistral key in Settings to dictate.");
  stopSpeaking();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: MIC });
  const ctx = new AudioContext();
  const an = ctx.createAnalyser(); an.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Float32Array(an.fftSize);
  const mime = pickMime();
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 96_000 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((r) => { rec.onstop = r; });
  rec.start(250);

  let cancelled = false, finish;
  const finished = new Promise((r) => { finish = r; });
  const t0 = performance.now();
  let floor = 0.004, speechMs = 0, lastVoice = 0, spoke = false, last = t0, n = 0;
  const timer = setInterval(() => {
    an.getFloatTimeDomainData(buf);
    let sum = 0; for (const v of buf) sum += v * v;
    const rms = Math.sqrt(sum / buf.length), now = performance.now(), dt = now - last; last = now;
    onLevel?.(rms);
    if (now - t0 < 350) { floor = Math.max(0.002, Math.min(0.05, (floor * n + rms) / (n + 1))); n++; return; } // learn room noise
    const loud = rms > Math.max(0.018, floor * 3.2);
    if (loud) { speechMs += dt; lastVoice = now; if (speechMs > 160) spoke = true; }
    else if (!spoke) speechMs = Math.max(0, speechMs - dt); // brief clicks don't count as speech
    if (spoke && now - lastVoice > silenceMs) finish("silence");
    else if (!spoke && now - t0 > noSpeechMs) finish("nospeech");
    else if (now - t0 > maxMs) finish("max");
  }, 50);

  const release = () => { clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {}); };
  cue("start");
  const done = finished.then(async (why) => {
    try { rec.state !== "inactive" && rec.stop(); await stopped; } finally { release(); }
    if (cancelled || why === "nospeech" || !spoke) return "";
    onPhase?.("transcribing");
    return transcribe(new Blob(chunks, { type: rec.mimeType || "audio/webm" }), s, hints);
  });
  return { done, stop: () => finish("manual"), cancel: () => { cancelled = true; finish("cancel"); } };
}

/** Push-to-talk. Returns { stop(): Promise<string> } that resolves with the Voxtral transcript. */
export async function record() {
  const s = await loadSettings();
  if (!s.mistralKey) throw new Error("Add a Mistral key in Settings to dictate.");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: MIC });
  const mime = pickMime();
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 96_000 });
  const chunks = [];
  rec.ondataavailable = (e) => chunks.push(e.data);
  const stopped = new Promise((r) => { rec.onstop = r; });
  rec.start();
  return {
    async stop() {
      rec.stop(); await stopped;
      stream.getTracks().forEach((t) => t.stop());
      return transcribe(new Blob(chunks, { type: rec.mimeType || "audio/webm" }), s);
    },
    cancel() { try { rec.stop(); } catch { /* already stopped */ } stream.getTracks().forEach((t) => t.stop()); },
  };
}
