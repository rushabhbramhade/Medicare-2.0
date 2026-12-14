#!/usr/bin/env bash
# Start the full Medicare AI stack: AI service (8000), API (12001), web (12000).
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="$ROOT/.run"
mkdir -p "$LOG_DIR"

if [ ! -d "$ROOT/apps/ai-service/.venv" ]; then
  echo "AI service venv missing. Run: cd apps/ai-service && uv venv .venv && uv pip install -r requirements.txt"
  exit 1
fi
if [ ! -f "$ROOT/apps/api/dist/main.js" ]; then
  echo "API build missing. Run: npm --workspace apps/api run build"
  exit 1
fi
if [ ! -d "$ROOT/apps/web/.next" ]; then
  echo "Web build missing. Run: npm --workspace apps/web run build"
  exit 1
fi
if ! command -v tesseract >/dev/null 2>&1; then
  echo "Tesseract is missing; installing OCR packages..."
  bash "$ROOT/scripts/install-ocr.sh" || {
    echo "Warning: Tesseract could not be installed. Text PDFs/TXT still work, but scanned images and scanned PDFs cannot be read."
    echo "Install it manually with: bash scripts/install-ocr.sh"
  }
fi

( cd "$ROOT/apps/ai-service" && . .venv/bin/activate && uvicorn app.main:app --host 0.0.0.0 --port 8000 > "$LOG_DIR/ai.log" 2>&1 & echo $! > "$LOG_DIR/ai.pid" )
( cd "$ROOT/apps/api" && node dist/main.js > "$LOG_DIR/api.log" 2>&1 & echo $! > "$LOG_DIR/api.pid" )
( cd "$ROOT/apps/web" && "$ROOT/node_modules/.bin/next" start -p 12000 > "$LOG_DIR/web.log" 2>&1 & echo $! > "$LOG_DIR/web.pid" )
sleep 2
# Launchers spawn child processes; record the real server PIDs so single-service
# stop/restart operations target the process that owns the port.
web_pid="$(ps -eo pid=,cmd= | awk '/next-server/ && !/awk/ && !/defunct/ { print $1; exit }')"
if [ -n "$web_pid" ]; then echo "$web_pid" > "$LOG_DIR/web.pid"; fi
ai_pid="$(ps -eo pid=,cmd= | awk 'index($0, "uvicorn app.main:app") && !/awk/ && !/defunct/ { print $1; exit }')"
if [ -n "$ai_pid" ]; then echo "$ai_pid" > "$LOG_DIR/ai.pid"; fi
api_pid="$(ps -eo pid=,cmd= | awk 'index($0, "node dist/main.js") && !/awk/ && !/defunct/ { print $1; exit }')"
if [ -n "$api_pid" ]; then echo "$api_pid" > "$LOG_DIR/api.pid"; fi

echo "Started Medicare AI stack."
echo "  Web: http://localhost:12000"
echo "  API: http://localhost:12001"
echo "  AI:  http://localhost:8000"
echo "Logs: $LOG_DIR"
