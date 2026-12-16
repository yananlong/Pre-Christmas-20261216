# Using Modal as the model provider

Glance can call either the legacy provider Models API (default) or your own OpenAI-compatible endpoint
on [Modal](https://modal.com). Pick **Model provider → Modal** in Settings and fill in:

| Field | Value |
| --- | --- |
| Modal endpoint URL | the `*.modal.run` URL of your deployed server (with or without `/v1`) |
| Model name | the exact model the server serves, e.g. `Qwen/Qwen2.5-VL-7B-Instruct` |
| Bearer token | optional, only if your endpoint checks one |

The same model handles both roles (running actions and proposing the 4 / 9 actions). For local
builds you can preset these in `extension/src/lib/keys.local.js` (see `keys.local.example.js`).

## Requirements for the model

- **Vision**: the agent and the suggester send screenshots as `image_url` content.
- **Tool calling**: the agent uses `tools` with `tool_choice: "required"`.
- **vLLM-style extras**: requests also carry `chat_template_kwargs` and `structured_outputs`
  (used for JSON-schema suggestions). vLLM accepts these; other servers may ignore or reject them.

## Minimal vLLM deployment

```python
# modal deploy serve.py
import modal

MODEL = "Qwen/Qwen2.5-VL-7B-Instruct"
image = modal.Image.debian_slim(python_version="3.12").pip_install("vllm", "huggingface_hub")
app = modal.App("glance-llm")
cache = modal.Volume.from_name("hf-cache", create_if_missing=True)

@app.function(image=image, gpu="H100", volumes={"/root/.cache/huggingface": cache},
              scaledown_window=300, timeout=600)
@modal.concurrent(max_inputs=8)
@modal.web_server(port=8000, startup_timeout=600)
def serve():
    import subprocess
    subprocess.Popen(["vllm", "serve", MODEL, "--port", "8000",
                      "--enable-auto-tool-choice", "--tool-call-parser", "hermes"])
```

Cold starts can take minutes; Glance retries connection errors and 5xx responses with backoff.
Adjust GPU, parser flags and image pins for the model you choose; check Modal's and vLLM's docs.
This snippet is a starting point, not tested against a specific model.
