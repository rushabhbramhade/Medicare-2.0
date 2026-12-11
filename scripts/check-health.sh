#!/usr/bin/env bash
echo "AI  : $(curl -s -m 8 http://localhost:8000/health || echo unreachable)"
echo
echo "API : $(curl -s -m 8 http://localhost:12001/health || echo unreachable)"
echo
echo "WEB : $(curl -s -m 8 -o /dev/null -w '%{http_code}' http://localhost:12000/login || echo unreachable)"
echo
