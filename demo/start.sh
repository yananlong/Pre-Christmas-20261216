#!/usr/bin/env bash
# Start GazeShop: YOLO/vision-model server in the background, EyeTrax eye tracker in the foreground.
#   demo/start.sh               # track (calibrates first time)
#   demo/start.sh --calibrate   # redo the 9-dot calibration
#   demo/start.sh --fake        # no camera, synthetic gaze
set -e
cd "$(dirname "$0")"

if ! curl -s -m 1 http://127.0.0.1:8765/health >/dev/null; then
  .venv/bin/python server/app.py > server.log 2>&1 &
  SERVER=$!
  trap 'kill $SERVER 2>/dev/null' EXIT
  echo "Starting YOLO server (log: demo/server.log)…"
  for _ in $(seq 1 40); do curl -s -m 1 http://127.0.0.1:8765/health >/dev/null && break; sleep 1; done
fi
echo "Server: $(curl -s http://127.0.0.1:8765/health)"

.venv-gaze/bin/python server/gaze.py "$@"
