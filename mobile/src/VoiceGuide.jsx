import React, { useEffect, useRef, useState } from 'react';
import { CapacitorHttp } from '@capacitor/core';
import { TEMP_FISH_API_KEY, TEMP_FISH_AGENT_ID } from '../../demo/fish-agent/temp-key.mjs';
import { VOICE_CHOICES, createVoiceSession, saveAgentId, saveVoice, savedAgentId, savedVoice, voiceGuideReady } from './voice-guide.js';

let widgetLoad = null;
const loadWidget = () => (widgetLoad ??= import('@fishaudio/agent-widget-embed'));

/** Settings section: voice choice, Fish key and agent ID, and a switch for the guide. */
export function VoiceGuideSettings({ guide, setGuide }) {
  const { voice, apiKey, agentId, on } = guide;
  const update = (patch) => setGuide({ ...guide, ...patch });
  return <section aria-label="Voice guide">
    <h2>Voice guide</h2>
    <p>A Fish Audio voice agent talks you through what Glance is and how to set it up. Pick the voice it speaks with. The choice applies from the next call.</p>
    <fieldset className="voices"><legend>Voice</legend>
      {VOICE_CHOICES.map((v) => <label key={v.id} className="voice-choice">
        <input type="radio" name="voice-guide" value={v.id} checked={voice === v.id} onChange={() => { saveVoice(v.id); update({ voice: v.id }); }} />
        <span lang={v.language}>{v.name}</span><small>{v.note} · {v.language === 'fr' ? 'Français' : 'English'}</small>
      </label>)}
    </fieldset>
    <label>Fish Audio API key <span>(kept only until the app closes)</span><input type="password" autoComplete="off" value={apiKey} onChange={(e) => update({ apiKey: e.target.value })} /></label>
    <label>Fish agent ID <span>(from demo/fish-agent/setup-agent.mjs)</span><input autoComplete="off" value={agentId} onChange={(e) => { saveAgentId(e.target.value); update({ agentId: e.target.value }); }} /></label>
    <button disabled={!on && !voiceGuideReady(guide)} onClick={() => update({ on: !on })}>{on ? 'Hide voice guide' : 'Show voice guide'}</button>
    {on && <p>Tap the voice guide button in the corner to start a call. Calls use the microphone.</p>}
  </section>;
}

// Optional build-time defaults from mobile/.env.local (git-ignored). A key set
// here is built into the APK: never share an APK built with one.
const BUILD_KEY = import.meta.env?.VITE_FISH_API_KEY || TEMP_FISH_API_KEY;
const BUILD_AGENT = import.meta.env?.VITE_FISH_AGENT_ID || TEMP_FISH_AGENT_ID;

export function initialGuide() {
  return { voice: savedVoice(), apiKey: BUILD_KEY, agentId: savedAgentId() || BUILD_AGENT, on: false };
}

/** The floating Fish call widget. Each call mints a token with the latest settings. */
export function VoiceGuideWidget({ guide, onError }) {
  const ref = useRef(null), latest = useRef(guide);
  latest.current = guide;
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    loadWidget().then(() => live && setReady(true), (error) => onError?.(`Voice guide failed to load: ${error.message}`));
    return () => { live = false; };
  }, [onError]);
  useEffect(() => {
    if (!ready || !ref.current) return;
    ref.current.sessionTokenProvider = () => createVoiceSession(latest.current, (options) => CapacitorHttp.post(options))
      .catch((error) => { onError?.(error.message); throw error; });
  }, [ready, onError]);
  if (!ready) return null;
  return <fish-agent ref={ref} agent-name="Glance guide" position="bottom-left" />;
}
