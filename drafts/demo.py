"""Smoke test for the vision model chat-completions API.

Run from anywhere:  python3 drafts/demo.py ["optional prompt"]
Reads VISION_API_KEY from the environment or the repo-root .env file.
"""
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

VISION_API_URL = "https://api.hcompany.ai/v1/chat/completions"
VISION_MODEL = "holo3-1-35b-a3b"
ENV_PATH = Path(__file__).resolve().parent.parent / ".env"


def load_env(path=ENV_PATH):
    """Load KEY=value lines into os.environ (shell vars win). Strips quotes."""
    if not path.exists():
        return
    with open(path) as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, _, v = line.partition("=")
            os.environ.setdefault(k.strip(), v.strip().strip("'\""))


def chat(prompt, max_tokens=2000):
    key = os.environ.get("VISION_API_KEY")
    if not key:
        sys.exit(f"VISION_API_KEY not set. Add it to {ENV_PATH} (see .env.example).")

    req = urllib.request.Request(
        VISION_API_URL,
        data=json.dumps({
            "model": VISION_MODEL,
            "messages": [{"role": "user", "content": prompt}],
            "max_tokens": max_tokens,
        }).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            choice = json.load(r)["choices"][0]
        # The vision model is a reasoning model: it may spend the whole budget thinking
        # and return content=None with finish_reason "length".
        content = choice["message"].get("content")
        if not content:
            sys.exit(
                f"No content returned (finish_reason={choice.get('finish_reason')}). "
                "The model likely ran out of tokens while reasoning; raise max_tokens."
            )
        return content
    except urllib.error.HTTPError as e:
        sys.exit(f"HTTP {e.code} from API: {e.read().decode(errors='replace')}")
    except urllib.error.URLError as e:
        sys.exit(f"Could not reach API: {e.reason}")


if __name__ == "__main__":
    load_env()
    prompt = " ".join(sys.argv[1:]) or "Say hello in one short paragraph."
    print(chat(prompt))
