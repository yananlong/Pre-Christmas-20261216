# Glance voice guide (Fish Audio Voice Agents)

A bilingual (English/French) voice agent that narrates Glance's intro and set-up, with a browser demo.
Follows the [Fish quickstart](https://docs.fish.audio/agents/quickstart.md). Needs Node 18+, no dependencies.

```bash
# 1. add FISH_API_KEY=... to .env in the repo root (git-ignored)
node demo/fish-agent/setup-agent.mjs   # create/update + publish the agent (saves its id in .fish-agent.json)
node demo/fish-agent/server.mjs        # open http://localhost:3000
```

Edit the script in [prompt.mjs](prompt.mjs) and re-run setup to publish changes. `FISH_VOICE_ID` overrides the voice.
