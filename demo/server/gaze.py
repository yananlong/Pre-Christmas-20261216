"""GazeShop eye tracker: EyeTrax (webcam + MediaPipe iris) -> WebSocket.

First run shows a 9-dot calibration (look at each dot until it moves on).
The trained model is saved, so later runs start tracking straight away.

    demo/.venv-gaze/bin/python demo/server/gaze.py              # track (calibrates if no saved model)
    demo/.venv-gaze/bin/python demo/server/gaze.py --calibrate  # redo calibration
    demo/.venv-gaze/bin/python demo/server/gaze.py --fake       # no camera: synthetic gaze for testing

Streams JSON to ws://127.0.0.1:8766 at ~30 Hz:
    {"x": 0..1, "y": 0..1, "face": bool, "blink": bool}   (fractions of the screen)
"""
import argparse
import asyncio
import json
import math
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODEL_FILE = ROOT / "models" / "gaze_model.pkl"
PORT = 8766

latest = {"x": 0.5, "y": 0.5, "face": False, "blink": False, "t": 0.0}
lock = threading.Lock()


def publish(**kw):
    with lock:
        latest.update(kw, t=time.time())


# ------------------------------------------------------------ websocket ---
async def ws_main():
    import websockets

    clients = set()

    async def handler(ws):
        clients.add(ws)
        print(f"[gaze] extension connected ({len(clients)})")
        try:
            await ws.wait_closed()
        finally:
            clients.discard(ws)

    async with websockets.serve(handler, "127.0.0.1", PORT):
        print(f"[gaze] streaming on ws://127.0.0.1:{PORT}")
        last_sent = 0.0
        while True:
            await asyncio.sleep(1 / 30)
            with lock:
                msg = dict(latest)
            if msg["t"] == last_sent or not clients:
                continue
            last_sent = msg["t"]
            data = json.dumps({k: (round(v, 4) if isinstance(v, float) else v) for k, v in msg.items()})
            for ws in list(clients):
                try:
                    await ws.send(data)
                except Exception:  # noqa: BLE001
                    clients.discard(ws)


def start_ws_thread():
    threading.Thread(target=lambda: asyncio.run(ws_main()), daemon=True).start()


# ------------------------------------------------------------- tracking ---
class EMA:
    """Extra smoothing on top of Kalman: dwell selection wants a steady point more than a fast one."""

    def __init__(self, alpha=0.35):
        self.a, self.v = alpha, None

    def step(self, x, y):
        self.v = (x, y) if self.v is None else (self.v[0] + self.a * (x - self.v[0]), self.v[1] + self.a * (y - self.v[1]))
        return self.v


def run_tracker(args):
    import numpy as np
    from eyetrax import GazeEstimator, run_9_point_calibration, run_5_point_calibration
    from eyetrax.filters import KalmanSmoother, make_kalman
    from eyetrax.utils.screen import get_screen_size
    from eyetrax.utils.video import camera, iter_frames

    est = GazeEstimator(model_name="ridge")
    if MODEL_FILE.exists() and not args.calibrate:
        est.load_model(MODEL_FILE)
        print(f"[gaze] loaded calibration from {MODEL_FILE} (use --calibrate to redo)")
    else:
        print("[gaze] calibration: keep your head still and look at each dot")
        (run_5_point_calibration if args.points == 5 else run_9_point_calibration)(est, camera_index=args.camera)
        if not hasattr(est.model.scaler, "mean_"):
            raise SystemExit("[gaze] calibration was cancelled or no face was seen. Run again.")
        MODEL_FILE.parent.mkdir(exist_ok=True)
        est.save_model(MODEL_FILE)
        print(f"[gaze] calibration saved to {MODEL_FILE}")

    sw, sh = get_screen_size()
    kalman, ema = KalmanSmoother(make_kalman()), EMA()
    start_ws_thread()
    print(f"[gaze] tracking. Screen {sw}x{sh}. Ctrl+C to stop.")

    n, t0 = 0, time.time()
    with camera(args.camera) as cap:
        for frame in iter_frames(cap):
            feats, blink = est.extract_features(frame)
            if feats is None:
                publish(face=False, blink=False)
                continue
            if blink:
                publish(face=True, blink=True)
                continue
            x, y = est.predict(np.array([feats]))[0]
            x, y = kalman.step(int(x), int(y))
            x, y = ema.step(x, y)
            publish(x=min(1.0, max(0.0, x / sw)), y=min(1.0, max(0.0, y / sh)), face=True, blink=False)
            n += 1
            if time.time() - t0 > 5:
                print(f"[gaze] {n / (time.time() - t0):.0f} fps")
                n, t0 = 0, time.time()


def run_fake():
    """Synthetic gaze that wanders, then fixates on the top-right of the screen (where the panel lives)."""
    start_ws_thread()
    print("[gaze] FAKE mode: no camera")
    t0 = time.time()
    while True:
        t = time.time() - t0
        phase = int(t // 4) % 2
        if phase == 0:
            x, y = 0.5 + 0.3 * math.cos(t), 0.5 + 0.3 * math.sin(t * 1.3)
        else:
            x, y = 0.80, 0.30
        publish(x=x, y=y, face=True, blink=False)
        time.sleep(1 / 30)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--calibrate", action="store_true", help="redo calibration even if a saved model exists")
    ap.add_argument("--points", type=int, default=9, choices=[5, 9])
    ap.add_argument("--camera", type=int, default=0)
    ap.add_argument("--fake", action="store_true", help="no camera; emit synthetic gaze")
    a = ap.parse_args()
    try:
        run_fake() if a.fake else run_tracker(a)
    except KeyboardInterrupt:
        pass
    except RuntimeError as e:
        if "camera" not in str(e):
            raise
        raise SystemExit(
            "\n[gaze] Can't open the webcam. macOS hasn't given this terminal app camera access.\n"
            "  1. System Settings > Privacy & Security > Camera: switch ON the app you ran this from\n"
            "     (Terminal, iTerm, or Visual Studio Code).\n"
            "  2. Quit that app completely (Cmd+Q) and reopen it. macOS only applies the change on restart.\n"
            "  3. Run demo/start.sh again.\n"
            "  (No camera handy? demo/start.sh --fake streams synthetic gaze.)"
        )
