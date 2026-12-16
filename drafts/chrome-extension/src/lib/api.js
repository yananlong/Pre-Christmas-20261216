// Talks to the local server. In the extension, calls go via the background
// service worker (avoids mixed-content/CORS problems on https pages).
export const isExt = typeof chrome !== "undefined" && !!chrome.runtime?.id;

export async function api(path, body) {
  if (isExt) {
    const r = await chrome.runtime.sendMessage({ type: "api", path, body });
    if (!r) throw new Error("No response from extension background");
    if (r.error) throw new Error(r.error);
    return r.data;
  }
  const res = await fetch(`/api${path}`, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : undefined);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
  return j;
}

// ---- screenshot -----------------------------------------------------------
async function rawCapture() {
  if (isExt) {
    const r = await chrome.runtime.sendMessage({ type: "capture" });
    if (!r || r.error) throw new Error(r?.error || "capture failed");
    return r.dataUrl;
  }
  // Standalone page: ask the browser to share the current tab once.
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, preferCurrentTab: true });
  try {
    const video = document.createElement("video");
    video.srcObject = stream; video.muted = true;
    await video.play();
    await new Promise((r) => setTimeout(r, 250));
    const c = document.createElement("canvas");
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext("2d").drawImage(video, 0, 0);
    return c.toDataURL("image/jpeg", 0.7);
  } finally { stream.getTracks().forEach((t) => t.stop()); }
}

/** Screenshot downscaled to maxW; returns {dataUrl,width,height} so model coords can be mapped back. */
export async function captureScreen(maxW = 1280) {
  const url = await rawCapture();
  const img = new Image();
  await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
  const scale = Math.min(1, maxW / img.width);
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return { dataUrl: c.toDataURL("image/jpeg", 0.7), width: c.width, height: c.height };
}

// ---- speech ---------------------------------------------------------------
let current = null;
export function stopSpeaking() {
  current?.pause(); current = null;
  window.speechSynthesis?.cancel();
}

/** Voxtral TTS; falls back to the browser's built-in voice on any failure. */
export async function speak(text) {
  stopSpeaking();
  if (!text) return { engine: "none" };
  try {
    const { audio_data, mime } = await api("/tts", { text });
    const bytes = Uint8Array.from(atob(audio_data), (c) => c.charCodeAt(0));
    const a = new Audio(URL.createObjectURL(new Blob([bytes], { type: mime })));
    current = a;
    await a.play();
    return { engine: "voxtral" };
  } catch (e) {
    if (window.speechSynthesis) {
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
      return { engine: "browser", reason: e.message };
    }
    throw e;
  }
}

export function startRecording() {
  return navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
    const rec = new MediaRecorder(stream);
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const done = new Promise((resolve) => {
      rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); resolve(new Blob(chunks, { type: rec.mimeType })); };
    });
    rec.start();
    return { stop: () => { rec.stop(); return done; } };
  });
}

export async function transcribe(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return (await api("/stt", { audio: btoa(bin), mime: blob.type })).text;
}
