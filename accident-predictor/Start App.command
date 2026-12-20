#!/bin/bash
# Double-click this file to start the US Accident Predictor.
cd "$(dirname "$0")"
URL="http://127.0.0.1:8000"

# Already running? Just open the website.
if lsof -i :8000 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "App is already running - opening $URL"
  open "$URL"
  exit 0
fi

# First time only: install the Python libraries.
if [ ! -x .venv/bin/python ]; then
  echo "First run: installing libraries (about 1 minute)..."
  python3 -m venv .venv && .venv/bin/pip install -q -r requirements.txt || { echo "Install failed"; read -n 1; exit 1; }
fi

echo "Starting the app... (close this window to stop it)"
(sleep 3; open "$URL") &
.venv/bin/python app.py
