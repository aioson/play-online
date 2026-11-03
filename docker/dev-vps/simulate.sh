#!/usr/bin/env bash
# Deixa o VPS simulado pronto para instalar um app pelo painel.
#
#   docker compose exec vps vps-simulate
#
# Roda DEPOIS do `vps-provision` (e depois de qualquer `vps-sync`). Faz cinco
# coisas, nesta ordem:
#
#   1. confere que o marketplace de mentira está no ar;
#   2. completa o build standalone do Next (o `install.sh` não copia
#      `.next/static` para dentro de `.next/standalone`, então o painel sobe
#      sem CSS nenhum — lacuna do instalador, ver §Lacunas do README);
#   3. reinstala os units systemd a partir da árvore sincronizada e liga o
#      timer do marca-passo;
#   4. normaliza os listeners do Caddy e troca o emissor de certificado para o
#      CA interno, porque a sessão do painel é um cookie `Secure`: sobre HTTP
#      puro o navegador nem armazena, e nada além da tela de login funciona;
#   5. grava as duas chaves de ambiente e reinicia os serviços.
#
# As chaves entram no .env do runtime — o mesmo arquivo que os units systemd
# carregam por EnvironmentFile:
#
#   AIOSON_COM_URL   onde o painel busca o Catálogo, o core baixa o build e o
#                    login troca a credencial. Em produção é
#                    https://aioson.com; aqui é o container `marketplace`,
#                    porque aquelas rotas ainda não existem lá
#                    (QA-FINDING-04 / OQ-5).
#
# A entrada do painel é o login de verdade — a mesma tela de produção, contra o
# marketplace simulado. O atalho `/dev-login`, que emitia sessão de dono sem
# credencial nenhuma, deixou de existir (SF-aioson-play-online-16): a defesa
# não é mais uma variável de ambiente, e sim a ausência da rota. O `.env` que
# ainda carregar `PANEL_DEV_LOGIN` de uma execução antiga é limpo aqui.
#
# Idempotente: rodar de novo só reescreve os valores e reinicia os serviços.

set -euo pipefail

log()  { printf '\033[1;36m[sim]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[sim]\033[0m WARN: %s\n' "$*" >&2; }
fail() { printf '\033[1;31m[sim]\033[0m ERRO: %s\n' "$*" >&2; exit 1; }

ROOT="${ROOT:-/opt/aioson/play-online}"
SRC="${SRC:-/opt/aioson/play-online-src}"
USER_NAME="${USER_NAME:-aioson}"
ENV_FILE="$ROOT/.env"
MARKETPLACE_URL="${AIOSON_COM_URL:-http://marketplace:8080}"
DOMAIN="${PLAY_DOMAIN:-127-0-0-1.sslip.io}"

[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE não existe — rode 'vps-provision' primeiro"

# ---------- 1. marketplace no ar ----------
log "procurando o marketplace em $MARKETPLACE_URL"
for _ in $(seq 1 30); do
  if curl -fsS "$MARKETPLACE_URL/health" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
[[ "${ready:-}" == "1" ]] || fail \
  "marketplace não respondeu em $MARKETPLACE_URL/health — confira 'docker compose ps marketplace'"

apps="$(curl -fsS "$MARKETPLACE_URL/health" | tr -d '{}"' | tr ',' '\n' | grep -m1 'apps:' || true)"
log "marketplace no ar (${apps:-apps desconhecidos})"

# ---------- 2. assets do build standalone do Next ----------
# O `install.sh` passou a fazer esta cópia (item I1 do plano de correções).
# Aqui ela continua existindo por causa do `vps-sync`, que rebuilda o app sem
# passar pelo instalador e portanto refaz o `.next` sem os assets.
#
# A diferença é que agora ele **avisa** quando encontra o bundle sem assets:
# logo depois de um `vps-provision`, isso é regressão do I1, e o ambiente de
# simulação não pode escondê-la compensando em silêncio.
copy_standalone_assets() {
  local app="$1"
  local base="$SRC/apps/$app"
  local standalone="$base/.next/standalone/apps/$app"
  [[ -d "$standalone" ]] || { warn "$app: build standalone ausente — rode 'vps-sync $app'"; return; }

  if [[ -d "$base/.next/static" && ! -d "$standalone/.next/static" ]]; then
    warn "$app: bundle standalone sem .next/static — se veio de um provision, o I1 regrediu"
  fi

  if [[ -d "$base/.next/static" ]]; then
    rm -rf "$standalone/.next/static"
    cp -r "$base/.next/static" "$standalone/.next/static"
  fi
  if [[ -d "$base/public" ]]; then
    rm -rf "$standalone/public"
    cp -r "$base/public" "$standalone/public"
  fi
  chown -R "$USER_NAME:$USER_NAME" "$standalone"
  log "$app: assets estáticos em dia no bundle standalone"
}

copy_standalone_assets panel
copy_standalone_assets portal

# ---------- 3. units systemd em dia com a árvore sincronizada ----------
# `vps-sync` copia o código mas não reinstala os units — quem faz isso é o
# install.sh. Um unit editado depois do provision ficaria só em $SRC, e o
# systemd continuaria rodando o antigo.
if [[ -d "$SRC/scripts/systemd" ]]; then
  install -m 0644 "$SRC/scripts/systemd/aioson-play-online.service"           /etc/systemd/system/
  install -m 0644 "$SRC/scripts/systemd/aioson-play-online-resurrect.service" /etc/systemd/system/
  install -m 0644 "$SRC/scripts/systemd/caddy.service"                        /etc/systemd/system/
  # Marca-passo (CAP-pv-heartbeat): um provision anterior ao timer não o tem, e
  # sem ele nada de fundo roda na bancada. `enable --now` é idempotente.
  if [[ -f "$SRC/scripts/systemd/aioson-play-online-heartbeat.timer" ]]; then
    install -m 0644 "$SRC/scripts/systemd/aioson-play-online-heartbeat.timer"   /etc/systemd/system/
    install -m 0644 "$SRC/scripts/systemd/aioson-play-online-heartbeat.service" /etc/systemd/system/
  fi
  systemctl daemon-reload
  log 'units systemd reinstalados a partir da árvore sincronizada'
  if [[ -f /etc/systemd/system/aioson-play-online-heartbeat.timer ]]; then
    systemctl enable --now aioson-play-online-heartbeat.timer >/dev/null 2>&1       && systemctl is-active --quiet aioson-play-online-heartbeat.timer       && log 'marca-passo: timer ligado (systemctl list-timers aioson-play-online-heartbeat.timer)'       || warn "marca-passo: timer não ligou — rode 'bash $SRC/scripts/install.sh --repair-heartbeat'"
  fi
fi

# Auxiliar dos servidores de banco (bancos-gerenciados, CAP-bgr-servidores):
# o script root e as 21 sockets saem da árvore sincronizada, pelo mesmo
# `install_db_helper` do install.sh. O motor do painel vem do DATABASE_URL.
if [[ -f "$SRC/scripts/db-helper/aioson-db-helper.sh" ]]; then
  db_kind=mariadb
  grep -q '^DATABASE_URL=.\?postgres' "$ENV_FILE" && db_kind=postgres
  bash "$SRC/scripts/install.sh" --repair-db-helper --db "$db_kind" --root "$ROOT" --src "$SRC" --user "$USER_NAME" \
    || warn "auxiliar de bancos: não reinstalou — rode 'bash $SRC/scripts/install.sh --repair-db-helper --db $db_kind'"
fi

# ---------- 4. Caddy: portas e certificado ----------
caddy_patch() {
  local path="$1" body="$2" label="$3"
  local code
  code="$(curl -s -o /dev/null -w '%{http_code}' -X PATCH \
    "http://127.0.0.1:2019/config/$path" \
    -H 'Content-Type: application/json' -d "$body")"
  if [[ "$code" != "200" ]]; then
    code="$(curl -s -o /dev/null -w '%{http_code}' -X POST \
      "http://127.0.0.1:2019/config/$path" \
      -H 'Content-Type: application/json' -d "$body")"
  fi
  [[ "$code" == "200" ]] && log "caddy: $label" || warn "caddy: $label falhou ($code)"
}

# O `install.sh` passou a afirmar os listeners (item I2). Aqui só conferimos:
# se vierem errados de um provision, é regressão, e o aviso importa mais do
# que o conserto silencioso.
listen_now="$(curl -s http://127.0.0.1:2019/config/apps/http/servers/srv0/listen 2>/dev/null || echo '?')"
if [[ "$listen_now" == '[":80",":443"]' ]]; then
  log "caddy: listeners :80 e :443 (postos pelo instalador)"
else
  warn "caddy: listeners vieram como ${listen_now} — o I2 regrediu; afirmando aqui"
  caddy_patch 'apps/http/servers/srv0/listen' '[":80",":443"]' 'listeners :80 e :443'
fi
caddy_patch 'apps/http/servers/srv0/automatic_https' '{}' 'automatic_https no padrão'
# ACME não tem como validar um domínio que só resolve para 127.0.0.1. O CA
# interno do Caddy emite na hora; o navegador avisa uma vez por host e segue.
caddy_patch 'apps/tls' \
  '{"automation":{"policies":[{"issuers":[{"module":"internal"}]}]}}' \
  'emissor interno de certificado'

# O CA raiz vive no volume do Caddy: todo `docker compose down -v` gera um novo,
# e o que estava importado no Windows deixa de valer **sem aviso** — o navegador
# volta a dizer ERR_CERT_AUTHORITY_INVALID e nada indica que o certificado é que
# mudou. Imprimir a impressão digital a cada execução torna isso visível: se ela
# mudou desde a última importação, é hora de reimportar.
#
# O repositório entra como bind mount somente-leitura, então quem copia é o
# host — o comando abaixo sai pronto.
CA_SRC="/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt"
if [[ -f "$CA_SRC" ]]; then
  log "CA raiz do Caddy — impressão digital $(
    openssl x509 -in "$CA_SRC" -noout -fingerprint 2>/dev/null | cut -d= -f2
  )"
  log "  exportar:  docker compose exec vps cat ${CA_SRC} > aioson-caddy-root.crt"
fi

# ---------- 5. chaves no .env do runtime ----------
set_env_key() {
  local key="$1" value="$2"
  if grep -q "^${key}=" "$ENV_FILE"; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$ENV_FILE"
    log "$key atualizado"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
    log "$key adicionado"
  fi
}

unset_env_key() {
  local key="$1"
  if grep -q "^${key}=" "$ENV_FILE"; then
    sed -i "/^${key}=/d" "$ENV_FILE"
    log "$key removido (a rota que ele destrancava não existe mais)"
  fi
}

set_env_key   AIOSON_COM_URL "$MARKETPLACE_URL"
unset_env_key PANEL_DEV_LOGIN
chown "$USER_NAME:$USER_NAME" "$ENV_FILE"
chmod 0600 "$ENV_FILE"

# ---------- 6. serviços releem o ambiente ----------
# EnvironmentFile é lido no start do unit, não a cada requisição: sem restart o
# painel continuaria falando com https://aioson.com.
log 'reiniciando API, painel e portal'
systemctl restart aioson-play-online.service aioson-panel.service aioson-portal.service

for _ in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:5181/health >/dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS http://127.0.0.1:5181/health >/dev/null 2>&1 \
  || warn "API não respondeu — veja 'journalctl -u aioson-play-online -n 50'"

# ---------- 7. o que o operador faz agora ----------
cat <<EOF

  Simulação pronta. Use HTTPS — o cookie de sessão do painel é 'Secure'.
  O certificado vem do CA interno do Caddy: o navegador avisa uma vez por
  host, e aceitar é o caminho esperado aqui.

    1. entre no painel  https://play.${DOMAIN}/
                        A tela é o login de verdade, contra o marketplace
                        simulado — ele aceita qualquer credencial e emite o
                        Bearer. Num VPS recém-provisionado a raiz leva ao
                        /firstrun, que reivindica a instalação; depois disso a
                        porta é o /login. Use sempre o MESMO e-mail: o dono é
                        o identificador que o marketplace deriva dele.
    2. catálogo         https://play.${DOMAIN}/install
    3. instale o Flow Deck com o domínio
                        flow-deck.${DOMAIN}
    4. app no ar        https://flow-deck.${DOMAIN}/_vps
    5. marca-passo      https://play.${DOMAIN}/heartbeat
                        "Batendo" e a hora da última batida avançando a cada
                        minuto (journalctl -u aioson-play-online-heartbeat -n 5)

  Marketplace:  http://localhost:${VPS_MARKETPLACE_PORT:-15080}
  Estados do Catálogo:
    curl http://localhost:${VPS_MARKETPLACE_PORT:-15080}/__mode/forbidden
    curl http://localhost:${VPS_MARKETPLACE_PORT:-15080}/__mode/list

EOF
