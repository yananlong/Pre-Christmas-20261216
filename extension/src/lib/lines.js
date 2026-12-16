// Onboarding lines spoken before the user has a Mistral key. They ship as pre-rendered Voxtral
// audio in public/voice/ (see scripts/make-voice.mjs), so even the first screens use Voxtral.
export const PRERENDERED = {
  welcome: "Hi, I'm Wink Wink, Nudge Nudge. I help you use the web with your eyes. This setup takes about a minute and I'll talk you through it. You can mute me any time with the speaker button at the top.",
  keys: "First, paste your legacy provider key so the Agent agents can work for you, and a Mistral key for my Voxtral voice and dictation. You can skip this and add them later in settings.",
};
