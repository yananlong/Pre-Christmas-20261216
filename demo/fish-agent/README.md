# Wink Wink, Nudge Nudge voice guide (Fish Audio Voice Agents)

A bilingual (English/French) voice agent that narrates the intro and set-up of Wink Wink, Nudge Nudge, with a browser demo.
Follows the [Fish quickstart](https://docs.fish.audio/agents/quickstart.md). Needs Node 18+, no dependencies.

```bash
# 1. add FISH_API_KEY=... to .env in the repo root (git-ignored)
node demo/fish-agent/setup-agent.mjs   # create/update + publish the agent (saves its id in .fish-agent.json)
node demo/fish-agent/server.mjs        # open http://localhost:3000
```

Edit the script in [prompt.mjs](prompt.mjs) and re-run setup to publish changes. `FISH_VOICE_ID` overrides the voice.

## Voices

The page lets you pick the voice the guide speaks with. The list lives in [voices.mjs](voices.mjs) and is shared with the Android app (Task & settings → Voice guide). Each call applies the choice as a per-session `overrides.voice_id`, so one published agent serves every voice. All of them are stock Fish Audio voices: do not add voices that clone a real person.

| Choice | Fish voice | Language |
|---|---|---|
| Energetic presenter (default) | Energetic Male | English |
| Calm narrator | Adrian (Fish Official) | English |
| Curious explainer | Ethan (Fish Official) | English |
| Confident narrator | Laura (Fish Official) | English |
| Friendly speaker | Sarah (Fish Official) | English |
| Voix claire | Lucas (Fish Official) | French |

On Android, enter a Fish API key (kept only until the app closes) and the agent ID that `setup-agent.mjs` printed, then tap *Show voice guide*.
To prefill both on builds made on your machine, copy [mobile/.env.example](../../mobile/.env.example) to `mobile/.env.local` (git-ignored). The key is then built into the APK, so don't share those APKs.
