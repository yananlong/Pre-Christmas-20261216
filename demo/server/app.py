"""GazeShop backend: YOLO vision + action ranking for the Chrome extension.

POST /scan   screenshot + DOM candidates  ->  ranked action tiles
GET  /health status (is YOLO loaded? is the legacy provider key set?)
GET  /mock/  a fake product page for reliable demos

Run:  demo/.venv/bin/python demo/server/app.py
"""
import base64
import io
import json
import os
import re
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutTimeout
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent.parent          # demo/
REPO = ROOT.parent
MODEL_PATH = ROOT / "models" / "icon_detect.pt"         # OmniParser v2 YOLOv8 UI-element detector
H_API_URL = "https://example.invalid/v1/chat/completions"
H_MODEL = "legacy-model-1"
LLM_TIMEOUT_S = 12


def load_env(path=REPO / ".env"):
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, _, v = line.partition("=")
            os.environ.setdefault(k.strip(), v.strip().strip("'\""))


load_env()

# ---------------------------------------------------------------- YOLO ----
yolo = None
yolo_error = None
try:
    from ultralytics import YOLO
    if MODEL_PATH.exists():
        yolo = YOLO(str(MODEL_PATH))
    else:
        yolo_error = f"model missing at {MODEL_PATH}"
except Exception as e:  # noqa: BLE001
    yolo_error = f"ultralytics unavailable: {e}"


def detect(img: Image.Image, scale: float) -> List[Dict[str, float]]:
    """Run YOLO on the screenshot; return boxes in CSS pixels."""
    if yolo is None:
        return []
    res = yolo.predict(img, imgsz=960, conf=0.12, iou=0.5, verbose=False)[0]
    boxes = []
    for (x1, y1, x2, y2), c in zip(res.boxes.xyxy.tolist(), res.boxes.conf.tolist()):
        boxes.append({"x": x1 / scale, "y": y1 / scale,
                      "w": (x2 - x1) / scale, "h": (y2 - y1) / scale, "conf": round(c, 3)})
    return boxes


def coverage(r: Dict[str, float], b: Dict[str, float]) -> float:
    ix = max(0.0, min(r["x"] + r["w"], b["x"] + b["w"]) - max(r["x"], b["x"]))
    iy = max(0.0, min(r["y"] + r["h"], b["y"] + b["h"]) - max(r["y"], b["y"]))
    inter = ix * iy
    if inter <= 0:
        return 0.0
    # how well do the two boxes agree (IoU), softened so a small icon inside a big button still counts
    union = r["w"] * r["h"] + b["w"] * b["h"] - inter
    return min(1.0, (inter / union) * 1.6)


# ------------------------------------------------------------ heuristics --
# (pattern, intent label, base score). First match wins. Tuned for Amazon-style pages.
INTENTS = [
    (r"proceed to (checkout|retail checkout)|^checkout$|place (your )?order", "Checkout", 0.98),
    (r"buy now", "Buy it now", 0.95),
    (r"add to (cart|basket)", "Add to cart", 0.92),
    (r"customer reviews|\bratings?\b|reviews?\b", "Read the reviews", 0.82),
    (r"see all (buying|reviews)|more buying choices", "See other sellers", 0.5),
    (r"^(size|colou?r|style)\b|select (size|colou?r)", "Pick a size / colour", 0.6),
    (r"^qty|quantity", "Change quantity", 0.45),
    (r"delete|remove", "Remove from cart", 0.4),
    (r"save for later|add to (list|wish ?list)", "Save for later", 0.5),
    (r"ask a question|questions", "Ask a question", 0.3),
    (r"returns?|delivery|shipping", "Delivery & returns", 0.35),
    (r"^search|search amazon|field-keywords", "Search", 0.3),
    (r"^(cart|basket)\b|nav-cart", "Open my cart", 0.55),
    (r"sign in|account", "My account", 0.2),
]
NOISE = re.compile(r"^(skip to|privacy|cookie|conditions of use|interest-based|©|back to top)", re.I)


def heuristic(el: Dict[str, Any], url: str) -> Optional[Dict[str, Any]]:
    hay = " ".join(str(el.get(k) or "") for k in ("text", "aria", "elId", "name")).strip()
    if not hay or NOISE.search(hay):
        return None
    for pat, label, score in INTENTS:
        if re.search(pat, hay, re.I):
            if label == "Read the reviews":
                m = re.search(r"([\d,]+)\s*(ratings?|reviews?)", hay, re.I)
                label = f"Read the reviews ({m.group(1)})" if m else label
            if label == "Pick a size / colour" and el.get("text"):
                label = f"Choose: {el['text'][:30]}"
            if "/cart" in url and label == "Checkout":
                score = 0.99
            return {"label": label, "score": score}
    # Product links on search/listing pages
    if el.get("tag") == "a" and el.get("inProductCard") and len(el.get("text", "")) > 20:
        return {"label": f"Open: {el['text'][:48]}", "score": 0.6}
    return {"label": (el.get("text") or el.get("aria") or "Unnamed control")[:48], "score": 0.12}


# ------------------------------------------------------------------ LLM ---
def llm_rank(title: str, url: str, cands: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    key = os.environ.get("LEGACY_PROVIDER_API_KEY")
    if not key:
        return None
    lines = [f'{c["id"]} | {c["label"]} | raw="{(c.get("text") or "")[:60]}" | visible={c["inView"]}'
             for c in cands[:40]]
    prompt = (
        "You help a paralysed, non-speaking person shop online using only their eyes. "
        "They pick from big tiles. Given the page and its controls, choose the 4 actions they most "
        "probably want next, most likely first. Give each a short friendly tile label (max 5 words) "
        "and a 6-word reason. If the page has a main purchase action (Buy now, Add to cart, "
        "Checkout, Place order) it must be one of the 4. Use each id at most once.\n\n"
        f"Page title: {title}\nURL: {url}\n\nControls (id | heuristic label | raw text | in view):\n"
        + "\n".join(lines)
        + '\n\nReply with ONLY JSON: {"top":[{"id":"...","label":"...","reason":"..."}]}'
    )
    req = urllib.request.Request(
        H_API_URL,
        data=json.dumps({"model": H_MODEL, "max_tokens": 700, "temperature": 0.2,
                         "messages": [{"role": "user", "content": prompt}]}).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=LLM_TIMEOUT_S) as r:
        msg = json.load(r)["choices"][0]["message"]
    text = msg.get("content") or msg.get("reasoning_content") or ""
    m = re.search(r"\{.*\}", text, re.S)
    if m:
        try:
            return json.loads(m.group(0))
        except ValueError:
            pass
    # Model output is sometimes slightly malformed JSON: salvage each tile object individually.
    top = []
    for obj in re.findall(r"\{[^{}]*\"id\"[^{}]*\}", text):
        g = lambda k: (re.search(rf'"{k}"\s*:\s*"([^"]*)"', obj) or [None, ""])[1]
        if g("id"):
            top.append({"id": g("id"), "label": g("label"), "reason": g("reason")})
    return {"top": top} if top else None


pool = ThreadPoolExecutor(max_workers=2)

# ------------------------------------------------------------------ API ---
app = FastAPI(title="GazeShop")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
app.mount("/mock", StaticFiles(directory=str(ROOT / "mock"), html=True), name="mock")


class ScanReq(BaseModel):
    url: str
    title: str = ""
    screenshot: Optional[str] = None     # data URL from chrome.tabs.captureVisibleTab
    viewport: Dict[str, float]           # {w, h}
    elements: List[Dict[str, Any]]
    useLLM: bool = True


@app.get("/health")
def health():
    return {"yolo": yolo is not None, "yoloError": yolo_error,
            "llm": bool(os.environ.get("LEGACY_PROVIDER_API_KEY")), "model": H_MODEL}


@app.post("/scan")
def scan(req: ScanReq):
    t0 = time.time()
    boxes: List[Dict[str, float]] = []
    if req.screenshot and yolo is not None:
        raw = base64.b64decode(req.screenshot.split(",", 1)[-1])
        img = Image.open(io.BytesIO(raw)).convert("RGB")
        boxes = detect(img, img.width / max(1.0, req.viewport["w"]))
    yolo_ms = int((time.time() - t0) * 1000)

    # Fuse DOM candidates with what YOLO actually sees on screen.
    cands = []
    matched = set()
    for el in req.elements:
        h = heuristic(el, req.url)
        if not h:
            continue
        vis = 0.0
        if el.get("inView") and boxes:
            scores = [coverage(el["rect"], b) for b in boxes]
            best = max(range(len(scores)), key=scores.__getitem__)
            vis = scores[best]
            if vis > 0.3:
                matched.add(best)
        score = h["score"] * 0.8 + vis * 0.15 + (0.05 if el.get("inView") else 0)
        cands.append({**el, "label": h["label"], "score": round(score, 3),
                      "vision": round(vis, 2), "source": "dom+yolo" if vis > 0.3 else "dom"})

    # Things YOLO sees that have no DOM element behind them (canvas, images, custom widgets).
    for i, b in enumerate(boxes):
        if i in matched or b["conf"] < 0.35 or b["w"] * b["h"] < 600:
            continue
        cands.append({"id": f"yolo-{i}", "label": "Unlabelled control (seen by YOLO)",
                      "rect": {k: b[k] for k in "xywh"}, "inView": True, "score": 0.1 + b["conf"] * 0.1,
                      "vision": b["conf"], "source": "yolo"})

    # Collapse duplicates (Amazon often repeats the same action) and sort.
    cands.sort(key=lambda c: -c["score"])
    seen, uniq = set(), []
    for c in cands:
        k = c["label"].lower()
        if k in seen:
            continue
        seen.add(k)
        uniq.append(c)

    ranker, llm_ms, top_ids, reasons = "heuristic", 0, [], {}
    if req.useLLM:
        t1 = time.time()
        try:
            # YOLO-only boxes have no text, so the LLM would just guess what they are.
            labelled = [c for c in uniq if c["source"] != "yolo"]
            out = pool.submit(llm_rank, req.title, req.url, labelled).result(timeout=LLM_TIMEOUT_S + 1)
            if out and out.get("top"):
                by_id = {c["id"]: c for c in uniq}
                for t in out["top"]:
                    c = by_id.get(str(t.get("id")))
                    if c and c["id"] not in top_ids:
                        top_ids.append(c["id"])
                        c["label"] = t.get("label") or c["label"]
                        reasons[c["id"]] = t.get("reason", "")
                if top_ids:
                    ranker = "agent"
        except Exception as e:  # noqa: BLE001 — any LLM hiccup falls back to heuristics
            if isinstance(e, FutTimeout):
                e = "timeout"
            print("LLM rank failed, using heuristic:", e)
        llm_ms = int((time.time() - t1) * 1000)

    if not top_ids:
        top_ids = [c["id"] for c in uniq[:4]]
    by_id = {c["id"]: c for c in uniq}
    top = [{**by_id[i], "reason": reasons.get(i, "")} for i in top_ids[:4]]
    rest = [c for c in uniq if c["id"] not in top_ids][:40]
    return {"top": top, "all": rest, "boxes": boxes, "ranker": ranker,
            "timing": {"yolo": yolo_ms, "llm": llm_ms, "total": int((time.time() - t0) * 1000)},
            "yolo": yolo is not None}


if __name__ == "__main__":
    import uvicorn
    print("YOLO:", "loaded" if yolo else yolo_error, "| legacy provider key:", bool(os.environ.get("LEGACY_PROVIDER_API_KEY")))
    uvicorn.run(app, host="127.0.0.1", port=8765)
