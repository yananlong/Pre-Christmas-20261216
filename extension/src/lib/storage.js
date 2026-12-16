// Settings live in chrome.storage.local (this browser profile only; never synced).
import { useEffect, useState, useCallback } from "react";
import { TEMP_KEYS, tempModal } from "../../../temp-keys.mjs";

// Optional gitignored src/lib/keys.local.js supplies default keys for local builds (never committed).
const KEYS_FILE = Object.values(import.meta.glob("./keys.local.js", { eager: true }))[0]?.default ?? {};
// TEMPORARY: hard-coded keys from the repo root's temp-keys.mjs; keys.local.js wins over them.
const nonEmpty = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
const LOCAL = { hKey: TEMP_KEYS.hKey, mistralKey: TEMP_KEYS.mistralKey, ...tempModal(), ...nonEmpty(KEYS_FILE) };

export const DEFAULTS = {
  provider: LOCAL.provider === "modal" ? "modal" : "hcompany",
  hKey: LOCAL.hKey || "",
  modalKey: LOCAL.modalKey || "", // Modal proxy token, wk-….ws-…
  modalUrl: LOCAL.modalUrl || "", // Modal Model API or Endpoint URL
  modalModel: LOCAL.modalModel || "",
  mistralKey: LOCAL.mistralKey || "",
  agentModel: "holo3-1-35b-a3b",
  suggestModel: "holo3-1-35b-a3b",
  ttsModel: "voxtral-mini-tts-3-0",
  sttModel: "voxtral-mini-transcribe-3",
  voice: "gb_oliver_neutral",
  sttLang: "en",
  confirmVoice: true,
  muted: false,
  grid: 2,
  profile: "",
  onboarded: false,
  maxSteps: 40,
};

const area = () => globalThis.chrome?.storage?.local;

// Old defaults that were saved by pressing Save; move them to the current default.
const migrate = (s) => {
  const o = s.voice === "gb_jane_neutral" ? { ...s, voice: DEFAULTS.voice } : s;
  // An empty saved key must not hide the built-in one.
  return {
    ...o,
    provider: o.provider === "modal" ? "modal" : "hcompany",
    hKey: o.hKey || DEFAULTS.hKey,
    mistralKey: o.mistralKey || DEFAULTS.mistralKey,
    modalKey: o.modalKey || DEFAULTS.modalKey,
    modalUrl: o.modalUrl || DEFAULTS.modalUrl,
    modalModel: o.modalModel || DEFAULTS.modalModel,
  };
};

export async function loadSettings() {
  const a = area();
  if (!a) return migrate({ ...DEFAULTS, ...JSON.parse(localStorage.getItem("glance") || "{}") });
  return migrate({ ...DEFAULTS, ...(await a.get(Object.keys(DEFAULTS))) });
}

export async function saveSettings(patch) {
  const a = area();
  if (!a) { localStorage.setItem("glance", JSON.stringify({ ...(await loadSettings()), ...patch })); return; }
  await a.set(patch);
}

/** [settings, update(patch)] kept in sync with storage (other panels too). */
export function useSettings() {
  const [s, setS] = useState(null);
  useEffect(() => {
    let live = true;
    loadSettings().then((v) => live && setS(v));
    const on = (changes, name) => {
      if (name !== "local") return;
      setS((p) => p && Object.fromEntries(Object.entries(p).map(([k, v]) => [k, k in changes ? changes[k].newValue ?? DEFAULTS[k] : v])));
    };
    globalThis.chrome?.storage?.onChanged?.addListener(on);
    return () => { live = false; globalThis.chrome?.storage?.onChanged?.removeListener(on); };
  }, []);
  const update = useCallback((patch) => { setS((p) => ({ ...p, ...patch })); return saveSettings(patch); }, []);
  return [s, update];
}
