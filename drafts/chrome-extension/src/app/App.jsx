import { useEffect, useState } from "react";
import { api, speak } from "../lib/api.js";

const Pill = ({ ok, children }) => (
  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${ok ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>{children}</span>
);

function Status() {
  const [h, setH] = useState(null);
  useEffect(() => { api("/health").then(setH).catch(() => setH({ ok: false })); }, []);
  if (!h) return <p className="text-sm text-slate-500">Checking server…</p>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Pill ok={h.ok}>server</Pill><Pill ok={h.vision}>legacy provider vision</Pill>
      <Pill ok={h.voice}>Voxtral voice</Pill><Pill ok={h.zendesk}>Zendesk</Pill>
      {!h.ok && <span className="text-xs text-slate-500">run <code>npm run dev</code></span>}
    </div>
  );
}

function Tools() {
  const [text, setText] = useState("Hello! Your gate is B12 and boarding starts at 10:40.");
  const [msg, setMsg] = useState("");
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold">Test bench</h2>
      <div className="mt-3 flex gap-2">
        <input className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" value={text} onChange={(e) => setText(e.target.value)} aria-label="Text to speak" />
        <button className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white" onClick={() => speak(text).then((r) => setMsg(`Spoke via ${r.engine}${r.reason ? ` (Voxtral failed: ${r.reason})` : ""}`)).catch((e) => setMsg(e.message))}>Speak</button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100"
          onClick={() => window.dispatchEvent(new CustomEvent("gazeaid:friction", { detail: { kind: "simulated", detail: "Simulated: stuck on the passport field", field: "Passport number" } }))}>Simulate friction</button>
        <span className="self-center text-xs text-slate-500">…then use the 👁 button (bottom right) → Describe page.</span>
      </div>
      {msg && <p className="mt-2 text-xs text-slate-600">{msg}</p>}
    </section>
  );
}

// A deliberately fiddly flight check-in, to give the overlay something to chew on.
function CheckIn() {
  const [f, setF] = useState({ ref: "", last: "", passport: "", expiry: "" });
  const [errs, setErrs] = useState({});
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    const x = {};
    if (!/^[A-Z0-9]{6}$/.test(f.ref)) x.ref = "Booking reference must be 6 letters/digits, capitals only.";
    if (!f.last) x.last = "Required";
    if (!/^[0-9]{9}$/.test(f.passport)) x.passport = "Passport number must be exactly 9 digits (no spaces).";
    if (!/^\d{2}\/\d{4}$/.test(f.expiry)) x.expiry = "Use MM/YYYY";
    setErrs(x);
  };
  const Field = ({ k, label, ph }) => (
    <label className="block text-sm">
      <span className="font-medium">{label}</span>
      <input value={f[k]} onChange={set(k)} placeholder={ph} aria-invalid={!!errs[k]}
        className={`mt-1 w-full rounded-lg border px-3 py-2 ${errs[k] ? "border-red-500" : "border-slate-300"}`} />
      {errs[k] && <span role="alert" className="text-xs text-red-600">{errs[k]}</span>}
    </label>
  );
  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold">✈ Demo: online check-in</h2>
      <Field k="ref" label="Booking reference" ph="ABC123" />
      <Field k="last" label="Last name" />
      <Field k="passport" label="Passport number" ph="9 digits" />
      <Field k="expiry" label="Passport expiry" ph="MM/YYYY" />
      <button className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white">Check in</button>
      {Object.keys(errs).length === 0 && f.ref && <p className="text-xs text-emerald-700">Looks good ✔</p>}
    </form>
  );
}

export default function App() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      <header>
        <h1 className="text-2xl font-bold">GazeAid</h1>
        <p className="text-sm text-slate-600">Vision + voice help for booking flows. This page is the standalone React app; the same overlay is injected by the Chrome extension on any site.</p>
      </header>
      <Status />
      <Tools />
      <CheckIn />
    </main>
  );
}
