#!/usr/bin/env bash
# AC-refound-09 — os cinco estados do Catálogo e o card de atualização, no
# painel real (build de produção, RSC, sessão de owner e banco de verdade).
# O único componente simulado é o outro lado do fio: o aioson.com ainda não
# expõe a rota (OQ-5 do PRD), então o smoke sobe um stub e aponta
# `AIOSON_COM_URL` para ele. Tudo daqui até a página é o caminho de produção.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$HERE/../../../../.." && pwd)"
# shellcheck disable=SC1091
. "$HERE/lib-ports.sh"
cd "$REPO_ROOT" || exit 1

# shellcheck disable=SC1091
set -a; source "$REPO_ROOT/.env"; set +a

export PANEL_DEV_LOGIN=1

CORE_PORT="${INTERNAL_API_PORT:-5181}"
PANEL_PORT="${PANEL_PORT:-3003}"
STUB_PORT="${STUB_PORT:-5399}"
BASE="http://127.0.0.1:$PANEL_PORT"
MODE_FILE="$(mktemp)"
AUTH_FILE="$(mktemp)"
JAR="$(mktemp)"
FAILURES=0

export AIOSON_COM_URL="http://127.0.0.1:$STUB_PORT"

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
set_mode() { printf '%s' "$1" > "$MODE_FILE"; }

# RULE-refound-08 fala de OFERTA, não de texto: o card sem versão-alvo explica a
# causa em prosa (que naturalmente contém a palavra "atualizar") e não deve
# renderizar nenhum controle acionável. A assertiva é estrutural — recorta o
# card de atualização, entre o seu título e o card seguinte, e olha se há
# `<button` ali dentro.
# O Next emite a página praticamente numa linha só, então o recorte é por
# caractere: do título do card de atualização até o título do card seguinte.
update_card() {
  node -e "
    let s='';
    process.stdin.on('data', (d) => { s += d; }).on('end', () => {
      const start = s.indexOf('Atualizações do Catálogo');
      if (start < 0) { process.stdout.write('CARD-NOT-RENDERED'); return; }
      const rest = s.slice(start);
      const end = rest.indexOf('Runtime');
      process.stdout.write(end > 0 ? rest.slice(0, end) : rest);
    });" <<<"$1"
}
offers_update() {
  if grep -q "<button" <<<"$(update_card "$2")"; then
    note "$1" "FAIL (update control rendered without a named target)"
    FAILURES=$((FAILURES + 1))
  else
    note "$1" "OK"
  fi
}

require_free_port "$CORE_PORT" RG-catalog-states
require_free_port "$PANEL_PORT" RG-catalog-states
require_free_port "$STUB_PORT" RG-catalog-states

set_mode list
node "$HERE/stub-aioson-com.mjs" "$STUB_PORT" "$MODE_FILE" "$AUTH_FILE" > /tmp/rg-catalog-stub.log 2>&1 &
STUB_PID=$!
cd "$REPO_ROOT/apps/core"
node dist/api/server-boot.js > /tmp/rg-catalog-core.log 2>&1 &
CORE_PID=$!
cd "$REPO_ROOT/apps/panel"
npx next start --port "$PANEL_PORT" > /tmp/rg-catalog-panel.log 2>&1 &
PANEL_PID=$!
cleanup() {
  kill "$STUB_PID" "$CORE_PID" "$PANEL_PID" 2>/dev/null || true
  kill_port "$CORE_PORT"
  kill_port "$PANEL_PORT"
  kill_port "$STUB_PORT"
  node "$HERE/seed-harness-app.mjs" clean >/dev/null 2>&1 || true
  rm -f "$JAR" "$MODE_FILE" "$AUTH_FILE"
}
trap cleanup EXIT

wait_for_http "http://127.0.0.1:$CORE_PORT/health"
wait_for_http "$BASE/"
curl -s -o /dev/null -c "$JAR" -L --max-time 20 "$BASE/dev-login"

# O painel serializa o dicionário i18n inteiro no payload RSC, então grepar o
# HTML cru provaria só que a chave existe. AC-refound-09 fala do que o dono LÊ:
# as assertivas rodam sobre a marcação visível, com os <script> removidos.
body() {
  curl -s -b "$JAR" -L --max-time 25 "$BASE$1" |
    node -e "let s='';process.stdin.on('data',d=>{s+=d}).on('end',()=>process.stdout.write(s.replace(/<script[\s\S]*?<\/script>/g,'')))"
}

APP_SLUG="$(node "$HERE/seed-harness-app.mjs" seed 2>/dev/null || echo '')"
if [ -z "$APP_SLUG" ]; then
  echo "[RG-catalog-states] FAILED — could not seed the harness app"
  exit 1
fi

echo "[RG-catalog-states] (a) lista povoada + Bearer do dono no fio"
set_mode list
CATALOG="$(body /install)"
contains "catalog lists the published app" "$CATALOG" "RG Harness App"
contains "catalog warns about vps_partial" "$CATALOG" "VPS parcial"
AUTH_SEEN="$(cat "$AUTH_FILE" 2>/dev/null || echo '')"
if [[ "$AUTH_SEEN" == Bearer\ * ]]; then
  note "RULE-refound-07: request carried the owner Bearer" "OK"
else
  note "RULE-refound-07: request carried the owner Bearer" "FAIL (got '$AUTH_SEEN')"
  FAILURES=$((FAILURES + 1))
fi
DETAIL="$(body "/apps/$APP_SLUG")"
contains "detail offers the update with a named target" "$DETAIL" "publicada v2.0.0"
if grep -q "<button" <<<"$(update_card "$DETAIL")"; then
  note "detail renders the update control" "OK"
else
  note "detail renders the update control" "FAIL (no control for a named target)"
  FAILURES=$((FAILURES + 1))
fi

echo "[RG-catalog-states] (b) catálogo vazio — nunca consequência de erro"
set_mode empty
CATALOG="$(body /install)"
contains "empty catalog names itself as empty" "$CATALOG" "Nenhum app publicado para VPS ainda"
absent   "empty catalog is not shown as unavailable" "$CATALOG" "Catálogo indisponível"
DETAIL="$(body "/apps/$APP_SLUG")"
contains "BR-refound-11: detail says the app is not in this catalog" "$DETAIL" "Este app não aparece no Catálogo"
offers_update "RULE-refound-08: no update offer without a target" "$DETAIL"

echo "[RG-catalog-states] (c) identidade não aceita — com reautenticação"
set_mode unauthenticated
CATALOG="$(body /install)"
contains "401 renders the identity state" "$CATALOG" "Sua identidade não foi aceita"
contains "BR-refound-09: identity state offers re-authentication" "$CATALOG" "Entrar novamente"
absent   "401 is not shown as an empty catalog" "$CATALOG" "Nenhum app publicado para VPS ainda"
absent   "401 is not shown as unavailable" "$CATALOG" "Catálogo indisponível"
DETAIL="$(body "/apps/$APP_SLUG")"
contains "detail declares the target could not be read" "$DETAIL" "Não foi possível consultar a versão publicada"
offers_update "RULE-refound-08: no update offer after a 401" "$DETAIL"

echo "[RG-catalog-states] (d) assinatura sem direito — SEM reautenticação"
set_mode forbidden
CATALOG="$(body /install)"
contains "403 renders the subscription state" "$CATALOG" "Sua assinatura não dá acesso ao Catálogo"
contains "BR-refound-10: keeps the Repository channel announced" "$CATALOG" "Publicar pelo canal Repositório"
absent   "BR-refound-10: offers no re-authentication that would not help" "$CATALOG" "Entrar novamente"
absent   "403 is not shown as an empty catalog" "$CATALOG" "Nenhum app publicado para VPS ainda"
absent   "403 is not shown as unavailable" "$CATALOG" "Catálogo indisponível"
DETAIL="$(body "/apps/$APP_SLUG")"
offers_update "RULE-refound-08: no update offer after a 403" "$DETAIL"

echo "[RG-catalog-states] (e) indisponível — rede, status e shape"
set_mode dead
CATALOG="$(body /install)"
contains "network failure renders unavailable" "$CATALOG" "Catálogo indisponível"
absent   "network failure is not shown as an empty catalog" "$CATALOG" "Nenhum app publicado para VPS ainda"
DETAIL="$(body "/apps/$APP_SLUG")"
offers_update "RULE-refound-08: no update offer while aioson.com is down" "$DETAIL"

set_mode server_error
contains "503 renders unavailable" "$(body /install)" "Catálogo indisponível"

set_mode invalid
CATALOG="$(body /install)"
contains "unexpected payload renders unavailable" "$CATALOG" "Catálogo indisponível"
absent   "unexpected payload is not shown as an empty catalog" "$CATALOG" "Nenhum app publicado para VPS ainda"

echo "[RG-catalog-states] egress da credencial"
set_mode unauthenticated
absent "no catalog state echoes the Bearer" "$(body /install)" "dev-bearer-token"

echo "[RG-catalog-states] server errors during the run"
PANEL_ERRORS=$(grep -c "⨯" /tmp/rg-catalog-panel.log || true)
check "panel logged no server error" "$PANEL_ERRORS" "0"

echo
if [ "$FAILURES" -gt 0 ]; then
  echo "[RG-catalog-states] FAILED — $FAILURES check(s) did not pass"
  exit 1
fi
echo "[RG-catalog-states] OK"
