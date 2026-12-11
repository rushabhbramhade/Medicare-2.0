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

( cd "$ROOT/apps/ai-service" && . .venv/bin/activate && uvicorn app.main:app --host 0.0.0.0 --port 8000 > "$LOG_DIR/ai.log" 2>&1 & echo $! > "$LOG_DIR/ai.pid" )
( cd "$ROOT/apps/api" && node dist/main.js > "$LOG_DIR/api.log" 2>&1 & echo $! > "$LOG_DIR/api.pid" )
( cd "$ROOT/apps/web" && "$ROOT/node_modules/.bin/next" start -p 12000 > "$LOG_DIR/web.log" 2>&1 & echo $! > "$LOG_DIR/web.pid" )
sleep 2
# `next start` spawns a next-server child; track that process instead of the launcher.
web_pid="$(ps -eo pid=,cmd= | awk '/next-server/ && !/awk/ { print $1; exit }')"
if [ -n "$web_pid" ]; then echo "$web_pid" > "$LOG_DIR/web.pid"; fi

echo "Started Medicare AI stack."
echo "  Web: http://localhost:12000"
echo "  API: http://localhost:12001"
echo "  AI:  http://localhost:8000"
echo "Logs: $LOG_DIR"
