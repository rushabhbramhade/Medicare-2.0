#!/usr/bin/env bash
# Stop services started by start-all.sh.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOG_DIR="$ROOT/.run"
for name in web api ai; do
  if [ -f "$LOG_DIR/$name.pid" ]; then
    pid="$(cat "$LOG_DIR/$name.pid")"
    kill "$pid" 2>/dev/null && echo "Stopped $name ($pid)" || echo "$name not running"
    rm -f "$LOG_DIR/$name.pid"
  fi
done

# `next start` spawns a next-server child that can outlive the launcher.
web_pid="$(ps -eo pid=,cmd= | awk '/next-server/ && !/awk/ && !/defunct/ { print $1; exit }')"
if [ -n "$web_pid" ]; then
  kill "$web_pid" 2>/dev/null && echo "Stopped web server ($web_pid)"
fi

# Fallback for processes left behind by an earlier session with stale pid files.
for pattern in "node dist/main.js" "uvicorn app.main:app" "next-server"; do
  pids="$(ps -eo pid=,cmd= | awk -v p="$pattern" 'index($0, p) && !/awk/ && !/defunct/ { print $1 }')"
  for pid in $pids; do
    kill "$pid" 2>/dev/null && echo "Stopped stale process $pid ($pattern)"
  done
done
