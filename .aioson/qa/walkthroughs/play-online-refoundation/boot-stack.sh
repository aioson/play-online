#!/usr/bin/env bash
# Sobe o stack real (API interna do core + painel Next do build de produção) com
# o stub do aioson.com no lugar do provedor que ainda não existe (OQ-5), e
# deixa tudo de pé para o walkthrough de QA dirigir o navegador.
#
# Ctrl-C ou `kill` no processo derruba os três.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$HERE/../../../.." && pwd)"
HARNESS="$REPO_ROOT/.aioson/context/features/play-online-refoundation/harness"
# shellcheck disable=SC1091
. "$HARNESS/lib-ports.sh"
cd "$REPO_ROOT" || exit 1

# shellcheck disable=SC1091
set -a; source "$REPO_ROOT/.env"; set +a

# A entrada do painel e o login de verdade contra o stub abaixo (AIOSON_COM_URL);
# o antigo atalho /dev-login saiu do build (SF-aioson-play-online-16).
CORE_PORT="${INTERNAL_API_PORT:-5181}"
PANEL_PORT="${PANEL_PORT:-3003}"
STUB_PORT="${STUB_PORT:-5399}"
MODE_FILE="${QA_MODE_FILE:-/tmp/qa-catalog-mode}"
AUTH_FILE="${QA_AUTH_FILE:-/tmp/qa-catalog-auth}"
export AIOSON_COM_URL="http://127.0.0.1:$STUB_PORT"

require_free_port "$CORE_PORT" QA-stack
require_free_port "$PANEL_PORT" QA-stack
require_free_port "$STUB_PORT" QA-stack

printf 'list' > "$MODE_FILE"
node "$HARNESS/stub-aioson-com.mjs" "$STUB_PORT" "$MODE_FILE" "$AUTH_FILE" > /tmp/qa-stub.log 2>&1 &
STUB_PID=$!
(cd "$REPO_ROOT/apps/core" && node dist/api/server-boot.js > /tmp/qa-core.log 2>&1) &
CORE_PID=$!
(cd "$REPO_ROOT/apps/panel" && npx next start --port "$PANEL_PORT" > /tmp/qa-panel.log 2>&1) &
PANEL_PID=$!

cleanup() {
  kill "$STUB_PID" "$CORE_PID" "$PANEL_PID" 2>/dev/null || true
  kill_port "$CORE_PORT"; kill_port "$PANEL_PORT"; kill_port "$STUB_PORT"
  node "$HARNESS/seed-harness-app.mjs" clean >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

wait_for_http "http://127.0.0.1:$CORE_PORT/health"
wait_for_http "http://127.0.0.1:$PANEL_PORT/"
node "$HARNESS/seed-harness-app.mjs" seed >/dev/null 2>&1 || true

echo "[QA stack] core=$CORE_PORT panel=$PANEL_PORT stub=$STUB_PORT mode-file=$MODE_FILE"
echo "[QA stack] ready"
wait "$PANEL_PID"
