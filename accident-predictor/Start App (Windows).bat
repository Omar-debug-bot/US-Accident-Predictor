@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (
  echo First run: installing libraries...
  python -m venv .venv
  .venv\Scripts\pip install -q -r requirements.txt
)
start "" http://127.0.0.1:8000
.venv\Scripts\python app.py
