#!/usr/bin/env bash
# The simulator keeps installations in memory only: register this panel's again.
set -euo pipefail
ROW=$(mysql -N -B -e 'select aioson_play_id, owner_email from aioson_play_online.installations limit 1')
PLAY_ID=$(echo "$ROW" | cut -f1); EMAIL=$(echo "$ROW" | cut -f2)
MP=$(sed -n 's/^AIOSON_COM_URL=//p' /opt/aioson/play-online/.env)
TOKEN=$(curl -s -X POST "$MP/api/app-auth/token" -H 'content-type: application/json' -d "{\"email\":\"$EMAIL\",\"password\":\"simulacao-2026\"}" | node -pe 'const j=JSON.parse(require("fs").readFileSync(0));j.access_token||j.token||JSON.stringify(j)')
echo "marketplace=$MP tokenLen=${#TOKEN}"
curl -s -o /dev/null -w "register=%{http_code}\n" -X POST "$MP/api/aioson-play/installations" -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' -d "{\"aioson_play_id\":\"$PLAY_ID\"}"
systemctl restart aioson-auth
for _ in $(seq 1 20); do curl -sf -o /dev/null "$(sed -n 's/^AIOSON_AUTH_INTERNAL_URL=//p' /opt/aioson/play-online/.env)/health" && break; sleep 2; done
systemctl is-active aioson-auth
