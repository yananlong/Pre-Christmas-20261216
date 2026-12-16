// Voices the Wink Wink, Nudge Nudge voice guide can speak with. Shared by the web demo
// (server.mjs) and the Android app (mobile/src/voice-guide.js).
//
// Every entry is a stock voice from the Fish Audio voice library: "Fish
// Official" voices, plus the guide's original voice. Do not add voices that
// clone a real person.
//
// A voice is applied per call through the session's `overrides`, so the one
// published agent serves every voice.

export const FIRST_MESSAGE_FR =
  "Bonjour, et bienvenue dans Wink Wink, Nudge Nudge. Je peux vous expliquer ce que c'est et comment l'installer. On commence par la présentation ?";

export const VOICES = [
  { id: "presenter", name: "Energetic presenter", note: "Upbeat and clear", language: "en", voiceId: "802e3bc2b27e49c2995d23ef70e6ac89" },
  { id: "narrator", name: "Calm narrator", note: "Steady and unhurried", language: "en", voiceId: "bf322df2096a46f18c579d0baa36f41d" },
  { id: "explainer", name: "Curious explainer", note: "Like a science teacher", language: "en", voiceId: "536d3a5e000945adb7038665781a4aca" },
  { id: "confident", name: "Confident narrator", note: "Firm and assured", language: "en", voiceId: "e3cd384158934cc9a01029cd7d278634" },
  { id: "friendly", name: "Friendly speaker", note: "Warm and engaged", language: "en", voiceId: "933563129e564b19a115bedd57b7406a" },
  { id: "francais", name: "Voix claire", note: "En français", language: "fr", voiceId: "f69bca092b674168a8d02d61ca20943c" },
];

export const DEFAULT_VOICE = "presenter";

/** The catalog entry for an id; unknown ids fall back to the default voice. */
export function voiceFor(id) {
  return VOICES.find((v) => v.id === id) || VOICES.find((v) => v.id === DEFAULT_VOICE);
}

/** The `overrides` object for POST /v1/agent/sessions. */
export function sessionOverrides(id) {
  const voice = voiceFor(id);
  const overrides = { voice_id: voice.voiceId, language: voice.language };
  if (voice.language === "fr") overrides.first_message = FIRST_MESSAGE_FR;
  return overrides;
}

/** What a picker needs to show: no voice ids. */
export const VOICE_CHOICES = VOICES.map(({ id, name, note, language }) => ({ id, name, note, language }));
