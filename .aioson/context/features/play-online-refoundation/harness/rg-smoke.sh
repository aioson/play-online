#!/usr/bin/env bash
# RG-smoke — o núcleo da refundação no stack real: dois canais e nenhuma
# superfície PaaS (AC-refound-01), catálogo e wizard (AC-refound-02), canal
# Repositório (AC-refound-03), guia de domínio (AC-refound-04), segurança do
# login (AC-refound-05) e banco gerenciado (AC-refound-06).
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
BASE="http://127.0.0.1:$PANEL_PORT"
API="http://127.0.0.1:$CORE_PORT/trpc"
JAR="$(mktemp)"
FAILURES=0

note() { printf '  %-58s %s\n' "$1" "$2"; }
check() {
  if [ "$2" = "$3" ]; then note "$1" "OK"; else note "$1" "FAIL (got $2, want $3)"; FAILURES=$((FAILURES + 1)); fi
}
contains() {
  if grep -qF "$3" <<<"$2"; then note "$1" "OK"; else note "$1" "FAIL (missing: $3)"; FAILURES=$((FAILURES + 1)); fi
}
absent() {
  if grep -qF "$3" <<<"$2"; then note "$1" "FAIL (leaked: $3)"; FAILURES=$((FAILURES + 1)); else note "$1" "OK"; fi
}

# Mesma guarda do RG-boot: um painel antigo na porta faria o smoke medir o
# build errado.
require_free_port "$CORE_PORT" RG-smoke
require_free_port "$PANEL_PORT" RG-smoke

cd "$REPO_ROOT/apps/core"
node dist/api/server-boot.js > /tmp/rg-smoke-core.log 2>&1 &
CORE_PID=$!
cd "$REPO_ROOT/apps/panel"
npx next start --port "$PANEL_PORT" > /tmp/rg-smoke-panel.log 2>&1 &
PANEL_PID=$!
cleanup() {
  kill "$CORE_PID" "$PANEL_PID" 2>/dev/null || true
  kill_port "$CORE_PORT"
  kill_port "$PANEL_PORT"
  rm -f "$JAR"
}
trap cleanup EXIT

wait_for_http "http://127.0.0.1:$CORE_PORT/health"
wait_for_http "$BASE/"
curl -s -o /dev/null -c "$JAR" -L --max-time 20 "$BASE/dev-login"

code() { curl -s -o /dev/null -w '%{http_code}' -b "$JAR" -L --max-time 25 "$BASE$1"; }
body() { curl -s -b "$JAR" -L --max-time 25 "$BASE$1"; }

echo "[RG-smoke] AC-refound-01 — exatamente dois canais, zero PaaS"
DASH="$(body /apps)"
contains "dashboard names the Catalog channel" "$DASH" "Instalar do Catálogo"
contains "dashboard names the Repository channel" "$DASH" "Conectar Repositório"
absent   "dashboard leaks no Projects nav" "$DASH" "/projects"
check    "/projects answers 404" "$(code /projects)" "404"
check    "/projects/<any> answers 404" "$(code /projects/whatever)" "404"

echo "[RG-smoke] AC-refound-02 / AC-refound-03 — as duas entradas respondem"
check "/install (Catálogo) responds" "$(code /install)" "200"
check "/repository (Repositório) responds" "$(code /repository)" "200"
contains "repository renders the GitHub flow" "$(body /repository)" "GitHub"

echo "[RG-smoke] AC-refound-04 — guia de domínio"
check "/domains/connect responds" "$(code /domains/connect)" "200"
GUIDE="$(body /domains/connect)"
contains "guide shows the DNS record step" "$GUIDE" "Valide a propagação"
PROBE=$(curl -s --max-time 20 -H "x-internal-auth: $INTERNAL_API_SECRET" \
  "$API/domains.probe?input=$(node -e "console.log(encodeURIComponent(JSON.stringify({hostname:'example.com',expectedIp:'203.0.113.10'})))")")
contains "domains.probe answers with a propagation status" "$PROBE" '"status"'

echo "[RG-smoke] AC-refound-05 — segurança do login"
check "/settings responds" "$(code /settings)" "200"
SETTINGS="$(body /settings)"
contains "settings offers 2FA enrollment" "$SETTINGS" "Ativar 2FA"
absent   "settings no longer claims 2FA is out of scope" "$SETTINGS" "Out-of-scope v1"
LOGIN="$(curl -s -L --max-time 20 "$BASE/login")"
absent "login hides the TOTP field until the server asks" "$LOGIN" 'name="totpCode"'

# AC-refound-05 / PROM-12 — um /dev-login aberto emitiria sessão de owner sem
# credencial nenhuma e anularia rate-limit e 2FA. O painel deste smoke roda com
# o opt-in ligado (o harness precisa da sessão); o que importa provar é o
# estado de um VPS de verdade, então sobe-se um segundo painel SEM o opt-in e
# confirma-se que a rota simplesmente não existe lá.
GATE_PORT=$((PANEL_PORT + 41))
if require_free_port "$GATE_PORT" RG-smoke >/dev/null 2>&1; then
  (
    cd "$REPO_ROOT/apps/panel"
    env -u PANEL_DEV_LOGIN npx next start --port "$GATE_PORT" > /tmp/rg-smoke-gate.log 2>&1 &
    echo $! > /tmp/rg-smoke-gate.pid
  )
  wait_for_http "http://127.0.0.1:$GATE_PORT/" 40 || true
  GATE_CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "http://127.0.0.1:$GATE_PORT/dev-login")
  check "dev-login answers 404 without the explicit opt-in" "$GATE_CODE" "404"
  kill "$(cat /tmp/rg-smoke-gate.pid 2>/dev/null)" 2>/dev/null || true
  kill_port "$GATE_PORT"
  rm -f /tmp/rg-smoke-gate.pid
else
  note "dev-login gate check" "SKIPPED (port $GATE_PORT busy)"
fi

echo "[RG-smoke] AC-refound-06 — banco gerenciado exposto no detalhe do app"
# O critério semeia e remove o próprio app para não depender do que já existe
# no host — assim vale igual num VPS recém-instalado.
APP_SLUG="$(node "$HERE/seed-harness-app.mjs" seed 2>/dev/null || echo '')"
if [ -n "$APP_SLUG" ]; then
  DETAIL="$(body "/apps/$APP_SLUG")"
  contains "app detail exposes the managed database card" "$DETAIL" "Banco gerenciado"
  contains "managed database is never public" "$DETAIL" "Sem porta pública"
  contains "app detail offers the catalog update surface" "$DETAIL" "Atualizações do Catálogo"
  node "$HERE/seed-harness-app.mjs" clean >/dev/null 2>&1 || true
else
  note "app detail managed database card" "FAIL (could not seed the harness app)"
  FAILURES=$((FAILURES + 1))
fi

echo "[RG-smoke] server errors during the run"
PANEL_ERRORS=$(grep -c "⨯" /tmp/rg-smoke-panel.log || true)
check "panel logged no server error" "$PANEL_ERRORS" "0"

echo
if [ "$FAILURES" -gt 0 ]; then
  echo "[RG-smoke] FAILED — $FAILURES check(s) did not pass"
  exit 1
fi
echo "[RG-smoke] OK"
