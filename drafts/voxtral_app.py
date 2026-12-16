"""Streamlit playground for Mistral Voxtral TTS + speech-to-text.

Run:  streamlit run drafts/voxtral_app.py
Reads MISTRAL_API_KEY from the environment or the repo-root .env file.
"""
import base64
import os
from pathlib import Path

import requests
import streamlit as st

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"
API = "https://api.mistral.ai/v1"


def load_env(path=ENV_PATH):
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, _, v = line.partition("=")
        os.environ.setdefault(k.strip(), v.strip().strip("'\""))


load_env()

st.set_page_config(page_title="Voxtral playground", page_icon="🎙️")
st.title("🎙️ Voxtral playground")

key = os.environ.get("MISTRAL_API_KEY") or st.sidebar.text_input("MISTRAL_API_KEY", type="password")
tts_model = st.sidebar.text_input("TTS model", os.environ.get("MISTRAL_TTS_MODEL", "voxtral-mini-tts-3-0"))
stt_model = st.sidebar.text_input("STT model", os.environ.get("MISTRAL_STT_MODEL", "voxtral-mini-transcribe-3"))
voice = st.sidebar.text_input("TTS voice_id", os.environ.get("MISTRAL_TTS_VOICE", "gb_jane_neutral"))

if not key:
    st.warning("Set MISTRAL_API_KEY in .env or the sidebar.")
    st.stop()

tab_tts, tab_stt, tab_round = st.tabs(["Text → Speech", "Speech → Text", "Round trip"])


def synth(text: str) -> bytes:
    r = requests.post(
        f"{API}/audio/speech",
        headers={"Authorization": f"Bearer {key}"},
        json={"model": tts_model, "input": text[:2000], "voice_id": voice, "response_format": "mp3"},
        timeout=60,
    )
    if not r.ok:
        raise RuntimeError(f"TTS {r.status_code}: {r.text[:300]}")
    return base64.b64decode(r.json()["audio_data"])


def transcribe(data: bytes, filename: str, mime: str) -> str:
    r = requests.post(
        f"{API}/audio/transcriptions",
        headers={"Authorization": f"Bearer {key}"},
        data={"model": stt_model},
        files={"file": (filename, data, mime)},
        timeout=120,
    )
    if not r.ok:
        raise RuntimeError(f"STT {r.status_code}: {r.text[:300]}")
    return r.json().get("text", "")


def get_audio(prefix: str):
    """Mic recording if this Streamlit supports it (>=1.39), else file upload."""
    if hasattr(st, "audio_input"):
        clip = st.audio_input("Record", key=f"{prefix}_mic")
        if clip:
            return clip.getvalue(), "speech.wav", "audio/wav"
    up = st.file_uploader("…or upload audio", type=["mp3", "wav", "m4a", "ogg", "webm", "flac"], key=f"{prefix}_up")
    if up:
        return up.getvalue(), up.name, up.type or "application/octet-stream"
    return None


with tab_tts:
    text = st.text_area("Text", "Hello! Click the blue Continue button at the bottom of the page.", height=120)
    if st.button("Speak", type="primary", disabled=not text.strip()):
        try:
            with st.spinner("Synthesising…"):
                mp3 = synth(text)
            st.audio(mp3, format="audio/mp3")
            st.download_button("Download mp3", mp3, "voxtral.mp3", "audio/mpeg")
        except Exception as e:
            st.error(str(e))

with tab_stt:
    clip = get_audio("stt")
    if clip and st.button("Transcribe", type="primary"):
        try:
            with st.spinner("Transcribing…"):
                st.text_area("Transcript", transcribe(*clip), height=150)
        except Exception as e:
            st.error(str(e))

with tab_round:
    st.caption("Speak/upload → transcribe → read the transcript back with TTS.")
    clip = get_audio("rt")
    if clip and st.button("Run round trip", type="primary"):
        try:
            with st.spinner("Transcribing…"):
                heard = transcribe(*clip)
            st.write(f"**Heard:** {heard}")
            if heard.strip():
                with st.spinner("Synthesising…"):
                    st.audio(synth(heard), format="audio/mp3")
        except Exception as e:
            st.error(str(e))
