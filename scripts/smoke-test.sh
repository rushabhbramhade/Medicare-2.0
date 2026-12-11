#!/usr/bin/env bash
# Non-destructive API smoke test.
# Usage: SMOKE_TOKEN="<supabase-access-token>" bash scripts/smoke-test.sh
API="${API_BASE:-http://localhost:12001/api/v1}"

if [ -z "$SMOKE_TOKEN" ]; then
  echo "Set SMOKE_TOKEN to a Supabase access token (sign in first)."
  exit 2
fi

pass=0
fail=0

check() {
  local name="$1"
  local url="$2"
  local code
  code="$(curl -s -m 45 -o /tmp/smoke_body.json -w '%{http_code}' "$url" -H "Authorization: Bearer $SMOKE_TOKEN")"
  if [ "$code" = "200" ]; then
    echo "PASS  $name ($code)"
    pass=$((pass + 1))
  else
    echo "FAIL  $name ($code)"
    head -c 200 /tmp/smoke_body.json
    echo
    fail=$((fail + 1))
  fi
}

check "api health" "http://localhost:12001/health"
check "profile" "$API/profile"
check "hospital search" "$API/hospitals/search?lat=19.0760&lng=72.8777&radius=5000&limit=5"
check "vault list" "$API/vault/documents"
check "icare status" "$API/icare/status"

echo "---"
echo "passed: $pass  failed: $fail"
[ "$fail" -eq 0 ]
