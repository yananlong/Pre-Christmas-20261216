// Voxtral via the local server (keys stay server-side): speak() = TTS, listenForWord() = STT.
// Everything fails soft: with no server or key, calibration still works with the mouse and the blink.
let audio = null;

export const stopSpeaking = () => { audio?.pause(); audio = null; speechSynthesis?.cancel?.(); };

export async function speak(text, lang) {
  stopSpeaking();
  try {
    const r = await fetch("/api/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    if (!r.ok) throw new Error(`tts ${r.status}`);
    const { audio_data, mime } = await r.json();
    audio = new Audio(`data:${mime};base64,${audio_data}`);
    await audio.play();
    return new Promise((res) => { audio.onended = res; audio.onerror = res; });
  } catch {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(text); u.lang = lang;
    speechSynthesis.speak(u);
  }
}

const blobToBase64 = async (blob) => {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
};

/**
 * Listens on the microphone in short clips and transcribes the ones with speech in them.
 * `onText(transcript)` is called for each; return true from it to stop. Returns { stop }.
 * Rejects if the microphone is denied. Clips under the loudness threshold are not uploaded.
 */
export async function listen({ lang, onText, clipMs = 2200, threshold = 0.04 }) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const ac = new AudioContext(), src = ac.createMediaStreamSource(stream), an = ac.createAnalyser();
  an.fftSize = 1024; src.connect(an);
  const buf = new Float32Array(an.fftSize);
  let alive = true;

  const loop = async () => {
    while (alive) {
      const rec = new MediaRecorder(stream);
      const chunks = []; let peak = 0;
      rec.ondataavailable = (e) => chunks.push(e.data);
      const stopped = new Promise((r) => { rec.onstop = r; });
      rec.start();
      const t0 = performance.now();
      while (alive && performance.now() - t0 < clipMs) {
        an.getFloatTimeDomainData(buf);
        let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v));
        peak = Math.max(peak, m);
        await new Promise((r) => setTimeout(r, 50));
      }
      rec.stop(); await stopped;
      if (!alive || peak < threshold) continue;
      try {
        const blob = new Blob(chunks, { type: rec.mimeType });
        const r = await fetch("/api/stt", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ audio: await blobToBase64(blob), mime: rec.mimeType, language: lang }) });
        if (r.ok && alive && onText((await r.json()).text ?? "")) break;
      } catch { /* try the next clip */ }
    }
    stop();
  };
  const stop = () => { if (!alive) return; alive = false; stream.getTracks().forEach((t) => t.stop()); ac.close().catch(() => {}); };
  loop();
  return { stop };
}
