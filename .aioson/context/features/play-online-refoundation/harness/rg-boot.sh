#!/usr/bin/env bash
# RG-boot — o stack de produção sobe: API interna do core (shared-secret) e o
# painel Next a partir do build, ambos respondendo, sem erro de servidor.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$HERE/../../../../.." && pwd)"
# shellcheck disable=SC1091
. "$HERE/lib-ports.sh"
cd "$REPO_ROOT" || exit 1

# shellcheck disable=SC1091
set -a; source "$REPO_ROOT/.env"; set +a

# /dev-login e fechado por padrao (AC-refound-05: um GET anonimo que emite
# sessao de owner anularia rate-limit e 2FA num VPS). O harness abre a porta
# explicitamente para si mesmo, e so para o processo que ele mesmo sobe.
export PANEL_DEV_LOGIN=1

CORE_PORT="${INTERNAL_API_PORT:-5181}"
PANEL_PORT="${PANEL_PORT:-3003}"

require_free_port "$CORE_PORT" RG-boot
require_free_port "$PANEL_PORT" RG-boot

cd "$REPO_ROOT/apps/core"
node dist/api/server-boot.js > /tmp/rg-boot-core.log 2>&1 &
CORE_PID=$!

cd "$REPO_ROOT/apps/panel"
npx next start --port "$PANEL_PORT" > /tmp/rg-boot-panel.log 2>&1 &
PANEL_PID=$!

cleanup() {
  kill "$CORE_PID" "$PANEL_PID" 2>/dev/null || true
  kill_port "$CORE_PORT"
  kill_port "$PANEL_PORT"
}
trap cleanup EXIT

echo "[RG-boot] waiting for the internal API on 127.0.0.1:$CORE_PORT"
wait_for_http "http://127.0.0.1:$CORE_PORT/health"
curl -sf --max-time 5 "http://127.0.0.1:$CORE_PORT/health" | grep -q '"ok":true'
echo "[RG-boot] core /health ok"

echo "[RG-boot] waiting for the panel on 127.0.0.1:$PANEL_PORT"
wait_for_http "http://127.0.0.1:$PANEL_PORT/"
curl -s -o /dev/null -w '%{http_code}' --max-time 10 "http://127.0.0.1:$PANEL_PORT/login" | grep -qE '^(200|307|308)$'
echo "[RG-boot] panel responding"

if grep -q "⨯" /tmp/rg-boot-panel.log; then
  echo "[RG-boot] FAILED — panel logged a server error:"
  grep -A 5 "⨯" /tmp/rg-boot-panel.log | head -20
  exit 1
fi

echo "[RG-boot] OK"
