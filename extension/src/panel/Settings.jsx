import { useState } from "react";
import { MODELS, PROVIDERS } from "../lib/llm.js";
import { Icon, Switch } from "./ui.jsx";

export function Settings({ s, update, onClose, onReplay }) {
  const [d, setD] = useState(s);
  const set = (k) => (e) => setD({ ...d, [k]: e.target.type === "number" ? Number(e.target.value) : e.target.value });
  const FIELDS = ["provider", "hKey", "modalKey", "modalUrl", "modalModel", "mistralKey", "agentModel", "suggestModel", "maxSteps", "voice", "sttLang", "confirmVoice", "muted", "profile"];
  const save = async () => {
    const trim = new Set(["hKey", "modalKey", "modalUrl", "modalModel", "mistralKey"]);
    const patch = Object.fromEntries(FIELDS.map((k) => [k, trim.has(k) && typeof d[k] === "string" ? d[k].trim() : d[k]]));
    await update(patch);
    onClose();
  };
  return (
    <div className="sheet" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="glass" role="dialog" aria-label="Settings">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>Settings</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        </div>

        <label className="field-label" htmlFor="s-prov">Model provider</label>
        <select id="s-prov" className="select" value={d.provider || "legacy-provider"} onChange={set("provider")}>{PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
        <p className="muted">legacy provider is the agent. A Modal API key runs it when the legacy provider key is empty, and whenever Modal is selected here.</p>

        <label className="field-label" htmlFor="s-h">legacy provider API key</label>
        <input id="s-h" className="input" type="password" autoComplete="off" value={d.hKey} onChange={set("hKey")} placeholder="example.invalid → API keys" />
        {d.provider !== "modal" && <>
          <label className="field-label" htmlFor="s-am">Agent model (runs the actions)</label>
          <select id="s-am" className="select" value={d.agentModel} onChange={set("agentModel")}>{MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select>
          <label className="field-label" htmlFor="s-sm">Suggestion model (proposes the 4 / 9 actions)</label>
          <select id="s-sm" className="select" value={d.suggestModel} onChange={set("suggestModel")}>{MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select>
        </>}

        <label className="field-label" htmlFor="s-mk">Modal API key</label>
        <input id="s-mk" className="input" type="password" autoComplete="off" value={d.modalKey || ""} onChange={set("modalKey")} placeholder="wk-….ws-… proxy token" />
        <label className="field-label" htmlFor="s-mu">Modal endpoint URL</label>
        <input id="s-mu" className="input" type="url" autoComplete="off" value={d.modalUrl || ""} onChange={set("modalUrl")} placeholder="https://your-model.us-west.modal.direct" />
        <label className="field-label" htmlFor="s-mm">Modal model name</label>
        <input id="s-mm" className="input" autoComplete="off" value={d.modalModel || ""} onChange={set("modalModel")} placeholder="model id from the Modal dashboard" />
        <label className="field-label" htmlFor="s-ms">Max agent steps</label>
        <input id="s-ms" className="input" type="number" min="3" max="60" value={d.maxSteps} onChange={set("maxSteps")} />

        <label className="field-label" htmlFor="s-m">Mistral API key (Voxtral)</label>
        <input id="s-m" className="input" type="password" autoComplete="off" value={d.mistralKey} onChange={set("mistralKey")} placeholder="console.mistral.ai → API keys" />
        <label className="field-label" htmlFor="s-v">Voxtral voice</label>
        <input id="s-v" className="input" value={d.voice} onChange={set("voice")} placeholder="gb_oliver_neutral" />
        <label className="field-label" htmlFor="s-l">Dictation language (blank = auto-detect)</label>
        <input id="s-l" className="input" value={d.sttLang} onChange={set("sttLang")} placeholder="en" maxLength={5} />
        <Switch title="Confirm spoken tasks" hint=" After a triple blink, read back what I heard and wait for a long-blink Yes / No" checked={d.confirmVoice} onChange={(v) => setD({ ...d, confirmVoice: v })} />
        <Switch title="Mute narration" hint=" Voice guidance during onboarding and runs" checked={d.muted} onChange={(v) => setD({ ...d, muted: v })} />

        <label className="field-label" htmlFor="s-p">About me (used to fill forms and write messages)</label>
        <textarea id="s-p" className="textarea" value={d.profile} onChange={set("profile")} placeholder={"Name: Alex Doe\nEmail: alex@example.com\nRole: Developer, London\nGitHub: alexdoe"} />
        <p className="muted">Shared with the selected model provider only while it runs a task. Never put passwords here.</p>

        <div className="row" style={{ justifyContent: "space-between", marginTop: 14 }}>
          <button className="btn small" onClick={onReplay}>Replay onboarding</button>
          <button className="btn primary" onClick={save}>Save</button>
        </div>
      </div>
    </div>
  );
}
