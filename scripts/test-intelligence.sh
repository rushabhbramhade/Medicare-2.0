#!/usr/bin/env bash
# Read-only API checks for the three intelligence modules.
set -u
API="${API_URL:-http://localhost:12001}"
TOKEN="${SMOKE_TOKEN:-${SMOKE_TOKEN_FILE:+$(cat "$SMOKE_TOKEN_FILE")}}"
if [ -z "${TOKEN:-}" ]; then
  echo "Set SMOKE_TOKEN to a Supabase access token, or SMOKE_TOKEN_FILE to a file containing one." >&2
  exit 1
fi

fail=0
check() {
  local name="$1" url="$2" jq_expr="$3"
  local body status
  body="$(curl -sS -w '\n%{http_code}' "$API$url" -H "Authorization: Bearer $TOKEN")"
  status="${body##*$'\n'}"
  body="${body%$'\n'*}"
  if [ "$status" != "200" ]; then
    echo "FAIL $name (HTTP $status)"
    fail=1
    return
  fi
  if [ -n "$jq_expr" ] && ! node -e "const d=JSON.parse(process.argv[1]); if(!($jq_expr)) process.exit(1)" "$body" 2>/dev/null; then
    echo "FAIL $name (unexpected shape)"
    fail=1
    return
  fi
  echo "PASS $name"
}

check "doctor search" "/api/v1/doctor-intelligence/doctors?limit=5" "Array.isArray(d.sources) && typeof d.total === 'number'"
check "doctor specialties" "/api/v1/doctor-intelligence/specialties" "Array.isArray(d.items) && d.items.length > 0"
check "medicine search" "/api/v1/medicine-intelligence/search?q=ibuprofen&limit=5" "Array.isArray(d.items) && Array.isArray(d.sources) && typeof d.total === 'number'"
check "medicine source health" "/api/v1/medicine-intelligence/sources/status" "Array.isArray(d.items)"
check "NPPA price link" "/api/v1/medicine-intelligence/prices/india" "Array.isArray(d.references) && d.references.some((x) => String(x.name).includes('NPPA'))"
check "provider profile" "/api/v1/doctor-intelligence/doctor-provider/me" "'doctor' in d"
check "my appointments" "/api/v1/appointments/me" "Array.isArray(d.items)"
check "ambulance directory" "/api/v1/emergency/ambulances" "Array.isArray(d.items) && d.items.every((x) => x.isDemo !== true)"

exit "$fail"
