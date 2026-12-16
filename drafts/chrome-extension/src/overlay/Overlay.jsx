import { useCallback, useEffect, useRef, useState } from "react";
import { api, captureScreen, isExt, speak, stopSpeaking, startRecording, transcribe } from "../lib/api.js";
import { startFrictionDetector } from "../lib/friction.js";

const btn = "rounded-lg px-3 py-2 text-sm font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 disabled:opacity-50";

export default function Overlay({ host }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [friction, setFriction] = useState(null);
  const [target, setTarget] = useState(null);
  const [auto, setAuto] = useState(false);
  const [voiceOut, setVoiceOut] = useState(true);
  const [rec, setRec] = useState(null);
  const [ticket, setTicket] = useState("");
  const autoRef = useRef(auto); autoRef.current = auto;
  const voiceRef = useRef(voiceOut); voiceRef.current = voiceOut;

  const ask = useCallback(async (question, context) => {
    setError(""); setTicket(""); setBusy("Looking at the page…"); setTarget(null);
    try {
      host.style.visibility = "hidden";               // keep our UI out of the screenshot
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 80)));
      let shot;
      try { shot = await captureScreen(); } finally { host.style.visibility = ""; }
      const res = await api("/vision", { image: shot.dataUrl, question, context });
      setAnswer(res.answer); setOpen(true);
      if (res.target) setTarget({ x: res.target.x / shot.width * innerWidth, y: res.target.y / shot.height * innerHeight });
      if (voiceRef.current) speak(res.answer).catch(() => {});
    } catch (e) { setError(e.message); setOpen(true); }
    finally { setBusy(""); }
  }, [host]);

  // Friction detection
  useEffect(() => startFrictionDetector((f) => {
    setFriction(f);
    if (autoRef.current) ask(undefined, `The user seems stuck (${f.kind}: ${f.detail}${f.field ? `, field "${f.field}"` : ""}). Explain simply what to do next.`);
  }), [ask]);
  useEffect(() => {
    const onSim = (e) => setFriction({ kind: "simulated", detail: "Simulated friction", field: "", ...e.detail, at: Date.now(), url: location.href });
    window.addEventListener("gazeaid:friction", onSim);
    return () => window.removeEventListener("gazeaid:friction", onSim);
  }, []);
  useEffect(() => {
    if (!isExt) return;
    const l = (m) => { if (m.type === "toggle") setOpen((o) => !o); };
    chrome.runtime.onMessage.addListener(l);
    return () => chrome.runtime.onMessage.removeListener(l);
  }, []);

  const toggleMic = async () => {
    setError("");
    try {
      if (!rec) { stopSpeaking(); setRec(await startRecording()); return; }
      const r = rec; setRec(null); setBusy("Listening…");
      const text = await transcribe(await r.stop());
      setBusy("");
      if (text.trim()) ask(text.trim()); else setError("Didn't catch that.");
    } catch (e) { setRec(null); setBusy(""); setError(e.message); setOpen(true); }
  };

  const readAloud = () => {
    const text = window.getSelection()?.toString().trim() || document.body.innerText.slice(0, 1500);
    speak(text).catch((e) => setError(e.message));
  };

  const fileTicket = async () => {
    try {
      const t = await api("/ticket", {
        page: location.hostname || "page", step: friction.field || friction.kind,
        summary: `${friction.detail}${friction.field ? ` (field: ${friction.field})` : ""}`,
        details: `URL: ${friction.url}\nSignal: ${friction.kind}\nAI guidance shown: ${answer || "(none)"}`,
      });
      setTicket(`Ticket #${t.id} sent to support.`); setOpen(true);
    } catch (e) { setError(e.message); setOpen(true); }
  };

  return (
    <div className="font-sans text-slate-900 text-base">
      {target && (
        <div className="pointer-events-none fixed rounded-full"
          style={{ left: target.x - 28, top: target.y - 28, width: 56, height: 56, border: "4px solid #f59e0b", background: "rgba(245,158,11,.25)", boxShadow: "0 0 0 4px rgba(255,255,255,.8)" }} />
      )}
      <div className="fixed bottom-4 right-4 flex flex-col items-end gap-2">
        {friction && (
          <div role="alert" className="w-80 rounded-xl border border-amber-300 bg-amber-50 p-3" style={{ boxShadow: "0 10px 30px rgba(15,23,42,.25)" }}>
            <p className="text-sm font-semibold">Looks like you might be stuck</p>
            <p className="text-xs text-slate-600">{friction.detail}{friction.field ? ` — ${friction.field}` : ""}</p>
            <div className="mt-2 flex gap-2">
              <button className={`${btn} bg-sky-600 text-white hover:bg-sky-700`} onClick={() => { setFriction(null); ask(undefined, `The user seems stuck (${friction.detail}${friction.field ? `, field "${friction.field}"` : ""}). Explain simply what to do next.`); }}>Help me</button>
              <button className={`${btn} bg-white border border-slate-300 hover:bg-slate-100`} onClick={fileTicket}>Contact support</button>
              <button className={`${btn} text-slate-500 hover:bg-amber-100`} aria-label="Dismiss" onClick={() => setFriction(null)}>✕</button>
            </div>
          </div>
        )}
        {open && (
          <div className="w-80 rounded-2xl border border-slate-200 bg-white p-4" style={{ boxShadow: "0 10px 30px rgba(15,23,42,.25)" }} role="dialog" aria-label="GazeAid assistant">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-sm font-bold tracking-wide">GazeAid</h2>
              <button className="text-slate-400 hover:text-slate-700" aria-label="Close" onClick={() => setOpen(false)}>✕</button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button className={`${btn} bg-sky-600 text-white hover:bg-sky-700`} disabled={!!busy} onClick={() => ask()}>👁 Describe page</button>
              <button className={`${btn} ${rec ? "bg-red-600 text-white animate-pulse" : "bg-slate-100 hover:bg-slate-200"}`} onClick={toggleMic}>{rec ? "■ Stop & ask" : "🎤 Ask by voice"}</button>
              <button className={`${btn} bg-slate-100 hover:bg-slate-200`} onClick={readAloud}>🔊 Read aloud</button>
              <button className={`${btn} bg-slate-100 hover:bg-slate-200`} onClick={() => { stopSpeaking(); setTarget(null); }}>⏹ Stop</button>
            </div>
            <div className="mt-3 flex flex-col gap-1 text-xs text-slate-600">
              <label className="flex items-center gap-2"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />Auto-help when I seem stuck</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={voiceOut} onChange={(e) => setVoiceOut(e.target.checked)} />Speak answers</label>
            </div>
            {busy && <p className="mt-3 text-sm text-slate-500" aria-live="polite">{busy}</p>}
            {answer && !busy && <p className="mt-3 rounded-lg bg-sky-50 p-2 text-sm leading-snug" aria-live="polite">{answer}</p>}
            {ticket && <p className="mt-2 text-sm text-emerald-700">{ticket}</p>}
            {error && <p className="mt-2 break-words text-xs text-red-600" role="alert">{error}</p>}
          </div>
        )}
        <button aria-label="Open GazeAid assistant" aria-expanded={open}
          className="h-14 w-14 rounded-full bg-sky-600 text-2xl text-white hover:bg-sky-700 focus:outline-none" style={{ boxShadow: "0 10px 30px rgba(15,23,42,.25)" }}
          onClick={() => setOpen((o) => !o)}>👁</button>
      </div>
    </div>
  );
}
