#!/usr/bin/env bash
# AIOSON Play Online — entrypoint da imagem de release (CAP-cloud-release-artifact).
#
# Faz, em tempo de boot do container, o que `scripts/install.sh` faz numa
# máquina: monta o `.env` da instalação, aplica as migrations, escreve a config
# do Caddy, publica as rotas do painel, do portal e do curinga, e — quando o
# operador passou um token de provisionamento — reivindica a instalação em nome
# do cliente. O que o instalador faz e aqui não acontece é tudo o que a imagem
# já resolveu em tempo de build: instalar Node, pnpm, PM2, Caddy, clonar e
# construir o código.
#
# Contrato de ambiente (IF-cloud-07). Só `DATABASE_URL` é obrigatória; a
# ausência de qualquer outra é o comportamento default do painel, nunca um erro:
#
#   DATABASE_URL             (obrigatória) mysql://… ou postgresql://…
#   DATABASE_PROVIDER        mysql — derivada da URL quando ausente (postgresql é
#                            recusado no boot: o cliente Prisma da imagem é mysql)
#   INTERNAL_API_SECRET      gerado e persistido no .env quando ausente
#   AIOSON_COM_URL           base do marketplace; default do painel é aioson.com
#   PLAY_DOMAIN              apex servido pelo Caddy; sem ele, nenhuma rota
#   PLAY_CHANNELS            catalog | catalog,repository
#   PLAY_EDGE_TARGET         FQDN da borda; liga o emissor interno e desliga o
#                            redirect para HTTPS (quem termina TLS é a borda)
#   PLAY_PROBE_TOKEN         habilita GET /api/health e POST /api/heartbeat
#                            (>= 32 chars)
#   PLAY_HEARTBEAT_SOURCE    quem bate o Marca-passo; padrão `operator` (o
#                            reconciliador do hosting bate a cada minuto e a
#                            imagem não traz timer próprio)
#   PLAY_FREE_APP_QUOTA      inteiro >= 0
#   PLAY_RELEASE_VERSION     gravada na imagem pelo build; sobrescrevível
#   PLAY_PROVISION_TOKEN     uso único; NUNCA gravado no .env
#   AIOSON_AUTH_URL          origem pública do aioson-auth desta instalação
#   AIOSON_AUTH_INTERNAL_URL loopback do aioson-auth, quando existir um
#   GITHUB_CLIENT_ID/SECRET  canal Repositório
#   PLAY_DB_ADMIN_URL        mysql://root:…@host:porta/ do mesmo servidor do
#                            DATABASE_URL; concede ao usuário do Play a
#                            administração do servidor, para o Catálogo criar o
#                            banco de cada app. Usada só no boot; NUNCA gravada
#                            no .env nem herdada pelos processos
#
# Estado do tenant (RULE-cloud-08) vive em dois caminhos e no banco: monte um
# volume em `/opt/aioson/play-online` e outro em `/var/lib/caddy` e a instância
# inteira é exportável.

set -euo pipefail

ROOT="${AIOSON_PLAY_ONLINE_ROOT:-/opt/aioson/play-online}"
SRC="/opt/aioson/play-online-src"
ENV_FILE="$ROOT/.env"
CADDY_CONFIG="/etc/caddy/caddy.json"
CADDY_ADMIN="${CADDY_ADMIN_URL:-http://127.0.0.1:2019}"
PANEL_PORT="${PANEL_PORT:-3003}"
PORTAL_PORT="${PORTAL_PORT:-3100}"
INTERNAL_API_PORT="${INTERNAL_API_PORT:-5181}"
# Marca de que o token de provisionamento desta instância já foi gasto. Vive no
# volume do runtime porque a garantia é por instalação, não por processo: um
# `docker restart` não pode tentar de novo um token de uso único.
PROVISION_MARKER="$ROOT/.provisioned"

log()  { printf '[play] %s\n' "$*"; }
warn() { printf '[play] WARN: %s\n' "$*" >&2; }
fail() { printf '[play] ERROR: %s\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------------------
# .env da instalação
# ---------------------------------------------------------------------------

# Escreve `chave=valor` no .env: substitui a linha quando ela já existe, anexa
# quando não. Mesma semântica de `upsert_env_var` do instalador, e pelo mesmo
# motivo: um container que reinicia com `PLAY_RELEASE_VERSION` nova não pode
# ficar com a versão antiga presa no arquivo — a sonda de saúde passaria a
# mentir sobre o que está no ar (AC-cloud-14).
upsert_env_var() {
  local key="$1" value="$2" escaped
  if grep -q "^${key}=" "$ENV_FILE" 2>/dev/null; then
    escaped="$(printf '%s' "$value" | sed -e 's/[\\&|]/\\&/g')"
    sed -i "s|^${key}=.*|${key}=${escaped}|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$key" "$value" >> "$ENV_FILE"
  fi
}

# Só escreve quando a variável veio preenchida. Ausência não pode apagar o que
# uma execução anterior configurou: um `docker restart` sem `PLAY_CHANNELS` no
# comando reabriria o canal Repositório numa instância que foi entregue com um
# canal só (RULE-cloud-04).
upsert_env_var_if_set() {
  local key="$1" value="${2:-}"
  [ -n "$value" ] || return 0
  upsert_env_var "$key" "$value"
}

# Lê uma chave já gravada no .env — o que torna o segredo gerado estável entre
# reinícios do container, desde que o runtime esteja num volume.
read_env_var() {
  sed -n "s/^${1}=//p" "$ENV_FILE" 2>/dev/null | head -n1 | tr -d '"'
}

derive_database_provider() {
  case "$1" in
    mysql://*|mysql2://*)          printf 'mysql' ;;
    postgres://*|postgresql://*)   printf 'postgresql' ;;
    *) fail "cannot infer DATABASE_PROVIDER from DATABASE_URL — set it explicitly (mysql|postgresql)" ;;
  esac
}

write_env() {
  mkdir -p "$ROOT"
  if [ ! -f "$ENV_FILE" ]; then
    : > "$ENV_FILE"
    printf '# Generated by the AIOSON Play Online release image entrypoint.\n' >> "$ENV_FILE"
  fi
  chmod 0600 "$ENV_FILE"

  local secret
  secret="${INTERNAL_API_SECRET:-$(read_env_var INTERNAL_API_SECRET)}"
  if [ -z "$secret" ]; then
    log 'generating INTERNAL_API_SECRET'
    secret="$(node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))")"
  fi

  upsert_env_var INTERNAL_API_SECRET        "$secret"
  # bancos-gerenciados (RULE-bgr-11): the image (release and hosted instance)
  # installs no database server; the panel offers the external connection.
  upsert_env_var PLAY_INSTALL_FORM          image
  upsert_env_var DATABASE_URL               "$DATABASE_URL"
  upsert_env_var DATABASE_PROVIDER          "$DATABASE_PROVIDER"
  upsert_env_var AIOSON_PLAY_ONLINE_ROOT    "$ROOT"
  upsert_env_var INTERNAL_API_PORT          "$INTERNAL_API_PORT"
  upsert_env_var PANEL_PORT                 "$PANEL_PORT"
  upsert_env_var PORTAL_PORT                "$PORTAL_PORT"
  upsert_env_var CADDY_ADMIN_URL            "$CADDY_ADMIN"
  upsert_env_var CADDY_STATE_DIR            "${CADDY_STATE_DIR:-/var/lib/caddy/.local/share/caddy}"
  upsert_env_var LOG_LEVEL                  "${LOG_LEVEL:-info}"
  upsert_env_var PLAY_RELEASE_VERSION       "${PLAY_RELEASE_VERSION:-0.0.0-dev}"

  # Num container quem bate o Marca-passo é o operador (play-vivo,
  # CAP-pv-hosted-heartbeat): o painel mostra "a batida vem do operador" e não
  # oferece o comando de reparo do VPS. Valor explícito vence; o já gravado no
  # .env sobrevive a um restart sem a variável.
  local heartbeat_source
  heartbeat_source="${PLAY_HEARTBEAT_SOURCE:-$(read_env_var PLAY_HEARTBEAT_SOURCE)}"
  upsert_env_var PLAY_HEARTBEAT_SOURCE      "${heartbeat_source:-operator}"

  upsert_env_var_if_set AIOSON_COM_URL           "${AIOSON_COM_URL:-}"
  upsert_env_var_if_set AIOSON_AUTH_URL          "${AIOSON_AUTH_URL:-}"
  upsert_env_var_if_set AIOSON_AUTH_INTERNAL_URL "${AIOSON_AUTH_INTERNAL_URL:-}"
  upsert_env_var_if_set GITHUB_CLIENT_ID         "${GITHUB_CLIENT_ID:-}"
  upsert_env_var_if_set GITHUB_CLIENT_SECRET     "${GITHUB_CLIENT_SECRET:-}"
  upsert_env_var_if_set PLAY_CHANNELS            "${PLAY_CHANNELS:-}"
  upsert_env_var_if_set PLAY_EDGE_TARGET         "${PLAY_EDGE_TARGET:-}"
  upsert_env_var_if_set PLAY_PROBE_TOKEN         "${PLAY_PROBE_TOKEN:-}"
  upsert_env_var_if_set PLAY_FREE_APP_QUOTA      "${PLAY_FREE_APP_QUOTA:-}"

  # `PLAY_ONLINE_DOMAIN` é o nome que o produto lê (o agregador de saúde monta
  # `play.<domínio>` a partir dele, e o instalador o grava com esse nome);
  # `PLAY_DOMAIN` é o nome que o operador digita. Os dois entram, como no VPS.
  if [ -n "${PLAY_DOMAIN:-}" ]; then
    upsert_env_var PLAY_DOMAIN        "$PLAY_DOMAIN"
    upsert_env_var PLAY_ONLINE_DOMAIN "$PLAY_DOMAIN"
    upsert_env_var PORTAL_BINDING_ID  "${PORTAL_BINDING_ID:-portal}"
  fi

  # O token de provisionamento é de uso único e não é configuração: gravá-lo
  # deixaria uma credencial de entrega em repouso no volume do cliente. O
  # instalador toma o mesmo cuidado.
  log "wrote $ENV_FILE"
}

# ---------------------------------------------------------------------------
# banco
# ---------------------------------------------------------------------------

wait_for_database() {
  log 'waiting for the database'
  local i
  for i in $(seq 1 60); do
    if node -e '
      const net = require("node:net");
      const url = new URL(process.argv[1]);
      const socket = net.connect({
        host: url.hostname,
        port: Number(url.port) || (url.protocol.startsWith("postgres") ? 5432 : 3306),
      });
      socket.setTimeout(2000);
      socket.on("connect", () => { socket.end(); process.exit(0); });
      socket.on("error", () => process.exit(1));
      socket.on("timeout", () => { socket.destroy(); process.exit(1); });
    ' "$DATABASE_URL" 2>/dev/null; then
      log "database is accepting connections (attempt $i)"
      return 0
    fi
    sleep 2
  done
  fail 'the database never accepted a connection — check DATABASE_URL and that the server is up'
}

# banco-do-app (decisão 6 do dono, AC-bda-13) — com `PLAY_DB_ADMIN_URL`, o
# usuário do `DATABASE_URL` passa a administrar o próprio servidor de banco e o
# Catálogo cria nele o banco de cada app. A credencial de administrador serve só
# a este passo: sai da URL pelo ambiente (nunca por argumento), chega ao cliente
# `mariadb` por `MYSQL_PWD` (nenhuma linha de comando a carrega), não entra no
# `.env` e deixa o ambiente antes do `pm2-runtime`, então nenhum processo do Play
# a herda. Sem ela, vale o que o usuário do Play já pode: sem permissão, o
# Catálogo oferece a conexão externa (BR-bda-04). Uma concessão que falha é um
# aviso, não um boot quebrado — o Play sobe no mesmo estado de sem a variável.
#
# Roda antes dos processos por um motivo do MariaDB: uma permissão global não
# alcança uma sessão que já estava aberta, e o core abre as dele ao subir.
grant_database_admin() {
  [ -n "${PLAY_DB_ADMIN_URL:-}" ] || return 0
  log 'granting the Play database user the administration of its server (PLAY_DB_ADMIN_URL)'

  local fields admin_user admin_host admin_port play_user
  if ! fields="$(node -e '
      const admin = new URL(process.env.PLAY_DB_ADMIN_URL);
      const play = new URL(process.env.DATABASE_URL);
      const isMysql = (url) => url.protocol === "mysql:" || url.protocol === "mariadb:";
      if (!isMysql(admin) || !isMysql(play)) process.exit(2);
      const portOf = (url) => url.port || "3306";
      if (admin.hostname !== play.hostname || portOf(admin) !== portOf(play)) process.exit(3);
      process.stdout.write([decodeURIComponent(admin.username), admin.hostname, portOf(admin), decodeURIComponent(play.username)].join("\t"));
    ' 2>/dev/null)"; then
    warn 'PLAY_DB_ADMIN_URL must be a mysql:// URL of the same server and port as DATABASE_URL — no grant; the Catálogo offers the external connection'
    return 0
  fi
  IFS=$'\t' read -r admin_user admin_host admin_port play_user <<< "$fields"
  if ! [[ "$play_user" =~ ^[A-Za-z0-9_.-]+$ && "$admin_user" =~ ^[A-Za-z0-9_.-]+$ ]]; then
    warn 'the database user names are not plain identifiers — no grant'
    return 0
  fi

  local admin_password hosts host sql=''
  admin_password="$(node -e 'process.stdout.write(decodeURIComponent(new URL(process.env.PLAY_DB_ADMIN_URL).password))')"
  if ! hosts="$(MYSQL_PWD="$admin_password" mariadb -h "$admin_host" -P "$admin_port" -u "$admin_user" -N -B \
      -e "SELECT Host FROM mysql.user WHERE User = '${play_user}'" 2>/dev/null)"; then
    warn 'could not read the Play database user with PLAY_DB_ADMIN_URL (check the credential) — no grant'
    return 0
  fi
  while IFS= read -r host; do
    [[ "$host" =~ ^[A-Za-z0-9_.:%-]+$ ]] || continue
    sql+="GRANT ALL PRIVILEGES ON *.* TO '${play_user}'@'${host}' WITH GRANT OPTION; "
  done <<< "$hosts"
  if [ -z "$sql" ]; then
    warn "the server has no account for ${play_user} — no grant"
    return 0
  fi

  local out
  if out="$(MYSQL_PWD="$admin_password" mariadb -h "$admin_host" -P "$admin_port" -u "$admin_user" -e "$sql" 2>&1)"; then
    log "the Play database user ${play_user} administers its server — the Catálogo creates each app's database there"
  else
    warn "the grant failed — the Catálogo offers the external connection: ${out}"
  fi
}

run_migrations() {
  local script
  case "$DATABASE_PROVIDER" in
    mysql)      script='prisma:migrate:deploy:mysql'    ;;
    postgresql) script='prisma:migrate:deploy:postgres' ;;
  esac
  log "applying Prisma migrations ($DATABASE_PROVIDER)"

  # O TCP abrir não significa que o servidor já aceita autenticação — um
  # MariaDB em primeira inicialização escuta antes de terminar o setup. Três
  # tentativas cobrem essa janela sem transformar um banco genuinamente errado
  # numa espera infinita.
  local i
  for i in 1 2 3; do
    if ( cd "$SRC/apps/core" && DATABASE_URL="$DATABASE_URL" pnpm "$script" ); then
      log 'migrations applied'
      return 0
    fi
    warn "migration attempt $i failed — retrying in 5s"
    sleep 5
  done
  fail 'prisma migrate deploy failed — the panel would start against an unknown schema'
}

# ---------------------------------------------------------------------------
# Caddy
# ---------------------------------------------------------------------------

# A política de TLS e o redirect dependem de haver uma borda na frente.
#
# Com `PLAY_EDGE_TARGET` a instância não é alcançável no nome público — quem
# atende ali é a borda, e é ela que resolve o desafio ACME. Um emissor ACME aqui
# tentaria validar um domínio que não aponta para este container e falharia em
# laço; o emissor interno emite na hora e a borda fala com a instância por HTTP.
# `disable_redirects` existe pelo mesmo motivo: o 308 para HTTPS que o Caddy
# adiciona sozinho transformaria a requisição vinda da borda num redirect para
# um endereço que a borda não vai seguir.
#
# Sem borda o comportamento é o do VPS: ACME de verdade e redirect automático.
write_caddy_config() {
  local stub="$SRC/scripts/caddy.json.stub"
  [ -f "$stub" ] || fail "caddy stub not found at $stub"

  if [ -n "${PLAY_EDGE_TARGET:-}" ]; then
    log "writing Caddy config behind the edge ${PLAY_EDGE_TARGET} (internal issuer, redirects off)"
    jq '.apps.tls.automation.policies = [{"issuers": [{"module": "internal"}]}]
        | .apps.http.servers.srv0.automatic_https = {"disable_redirects": true}' \
      "$stub" > "$CADDY_CONFIG"
  else
    log 'writing Caddy config for direct exposure (ACME issuer, automatic redirects)'
    cp "$stub" "$CADDY_CONFIG"
  fi
}

caddy_admin_ready() {
  local i
  for i in $(seq 1 60); do
    if curl -fsS "${CADDY_ADMIN}/config/" > /dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  return 1
}

caddy_patch() {
  local path="$1" body="$2" label="$3" code
  code="$(curl -s -o /dev/null -w '%{http_code}' -X PATCH \
    "${CADDY_ADMIN}/config/${path}" \
    -H 'Content-Type: application/json' -d "$body" 2>/dev/null)" || code='000'
  if [ "$code" != '200' ]; then
    code="$(curl -s -o /dev/null -w '%{http_code}' -X POST \
      "${CADDY_ADMIN}/config/${path}" \
      -H 'Content-Type: application/json' -d "$body" 2>/dev/null)" || code='000'
  fi
  if [ "$code" = '200' ]; then log "  caddy: $label"; else warn "caddy: $label failed (HTTP $code)"; fi
}

# Publica uma rota pelo `@id` dela, sem duplicar e sem trocá-la de lugar —
# mesma razão do `publish_caddy_route` do instalador. `POST` puro em `.../routes`
# **anexa**: cada reinício empilharia outra cópia de painel, portal e curinga, e
# como o curinga é `terminal`, tudo atrás dele viraria rota morta.
#
# `PATCH /id/<@id>` substitui no lugar e preserva a ordem: o curinga continua
# por último e as rotas de app que o core insere em `routes/0` continuam à
# frente de todas.
publish_caddy_route() {
  local route_id="$1" payload="$2" label="$3" code

  code="$(curl -s -o /dev/null -w '%{http_code}' -X PATCH \
    "${CADDY_ADMIN}/id/${route_id}" \
    -H 'Content-Type: application/json' -d "$payload" 2>/dev/null)" || code='000'
  if [ "$code" = '200' ]; then
    log "  route ${label} updated in place"
    return 0
  fi

  code="$(curl -s -o /dev/null -w '%{http_code}' -X POST \
    "${CADDY_ADMIN}/config/apps/http/servers/srv0/routes" \
    -H 'Content-Type: application/json' -d "$payload" 2>/dev/null)" || code='000'
  if [ "$code" = '200' ]; then
    log "  route ${label} added"
  else
    warn "could not publish Caddy route ${label} (HTTP ${code})"
  fi
}

# Reafirma a configuração viva depois que o Caddy subiu.
#
# O `--resume` do ecosystem sobe a partir do autosave, não do caddy.json — é o
# que faz as rotas dos apps instalados sobreviverem a um `docker restart`. O
# preço é que o autosave de ontem pode contradizer o ambiente de hoje: listeners
# sem `:443`, política de TLS de antes de a borda existir. Afirmar custa três
# chamadas e remove a dependência do que sobrou da execução anterior.
assert_caddy_state() {
  caddy_patch 'apps/http/servers/srv0/listen' '[":80",":443"]' 'listeners :80 and :443'

  if [ -n "${PLAY_EDGE_TARGET:-}" ]; then
    caddy_patch 'apps/tls' \
      '{"automation":{"policies":[{"issuers":[{"module":"internal"}]}]}}' \
      'internal certificate issuer (behind the edge)'
    caddy_patch 'apps/http/servers/srv0/automatic_https' \
      '{"disable_redirects":true}' \
      'HTTPS redirects off (the edge terminates TLS)'
  else
    caddy_patch 'apps/http/servers/srv0/automatic_https' '{}' 'automatic_https at its default'
  fi
}

publish_base_routes() {
  if [ -z "${PLAY_DOMAIN:-}" ]; then
    log 'no PLAY_DOMAIN — skipping Caddy routes (the panel still answers on its own port)'
    return 0
  fi

  log "configuring Caddy routes for ${PLAY_DOMAIN}"

  # Atrás de uma borda (PLAY_EDGE_TARGET) o endereço que o cliente recebe é o
  # apex da instância — `https://<slug>.<base>` abre o painel (AC-cloud-10) — e
  # o portal cede o apex e passa a responder em `portal.<domínio>`. O painel
  # precisa receber o host que o navegador usou, sem reescrita na borda: o
  # Next.js recusa uma Server Action cujo `Origin` não bate com o
  # `X-Forwarded-Host`, e o cookie de sessão é `Domain=<host exato>`. Numa VPS
  # (sem borda) nada muda: `play.<domínio>` é o painel e o apex é o portal.
  local panel_hosts portal_host
  if [ -n "${PLAY_EDGE_TARGET:-}" ]; then
    panel_hosts="\"play.${PLAY_DOMAIN}\", \"${PLAY_DOMAIN}\""
    portal_host="portal.${PLAY_DOMAIN}"
  else
    panel_hosts="\"play.${PLAY_DOMAIN}\""
    portal_host="${PLAY_DOMAIN}"
  fi

  publish_caddy_route 'aioson-panel-route' "$(cat <<ROUTEJSON
{
  "@id": "aioson-panel-route",
  "match": [{"host": [${panel_hosts}]}],
  "handle": [{
    "handler": "reverse_proxy",
    "upstreams": [{"dial": "127.0.0.1:${PANEL_PORT}"}]
  }]
}
ROUTEJSON
)" 'panel'

  publish_caddy_route 'aioson-portal-route' "$(cat <<ROUTEJSON
{
  "@id": "aioson-portal-route",
  "match": [{"host": ["${portal_host}"]}],
  "handle": [{
    "handler": "reverse_proxy",
    "upstreams": [{"dial": "127.0.0.1:${PORTAL_PORT}"}]
  }]
}
ROUTEJSON
)" 'portal'

  # Curinga: não pode fazer reverse_proxy. Um subdomínio sem app ligado precisa
  # dizer isso e parar ali; discar para o próprio host faz o pedido voltar ao
  # Caddy e expirar. Cada app instalado ganha uma rota de host exato que o core
  # insere à frente desta (PUT .../routes/0).
  publish_caddy_route 'aioson-wildcard-route' "$(cat <<ROUTEJSON
{
  "@id": "aioson-wildcard-route",
  "match": [{"host": ["*.${PLAY_DOMAIN}"]}],
  "handle": [
    {
      "handler": "static_response",
      "status_code": 404,
      "headers": {"Content-Type": ["text/plain; charset=utf-8"]},
      "body": "No app is bound to this subdomain.\n"
    }
  ],
  "terminal": true
}
ROUTEJSON
)" 'wildcard catch-all'
}

# ---------------------------------------------------------------------------
# apps instalados
# ---------------------------------------------------------------------------

wait_for_core() {
  local i
  for i in $(seq 1 90); do
    if curl -fsS --max-time 5 "http://127.0.0.1:${INTERNAL_API_PORT}/health" > /dev/null 2>&1; then
      return 0
    fi
    sleep 2
  done
  return 1
}

# Um `docker restart` derruba o daemon do PM2 inteiro. O ecosystem da imagem
# devolve core, painel, portal e Caddy — mas os apps instalados não estão nele:
# eles pertencem a quem instalou, e cada um tem o próprio
# `$ROOT/ecosystem/<slug>.config.js`, escrito pelo core na instalação.
#
# Sem este passo o reinício produz exatamente o estado que um VPS evita com o
# `aioson-play-online-resurrect.service` (AC-RC-15): o banco continua dizendo
# `running`, o Caddy continua roteando o subdomínio, e o processo não existe —
# o app responde 502 e nada no painel explica por quê.
#
# A fonte da verdade é o que o banco diz que deveria estar no ar, não o dump do
# PM2. Um app que o dono parou de propósito está `stopped` no banco e não pode
# voltar sozinho só porque o container reiniciou.
restore_installed_apps() {
  local secret slugs slug file restored=0
  secret="$(read_env_var INTERNAL_API_SECRET)"
  [ -n "$secret" ] || return 0

  # `{"status":"running"}` percent-encoded — o formato de entrada de uma query
  # tRPC por GET, o mesmo que `apps/panel/lib/internal-api.ts` monta.
  # `|| slugs=""`: `post_boot` roda em segundo plano herdando `set -euo pipefail`,
  # e um curl que estoure os 20 s num host carregado faria a atribuição falhar e
  # encerraria o subshell — pulando `claim_provisioning_token` sem nenhum aviso.
  # Sem a lista o boot segue: os apps não voltam agora (o reconciliador da
  # Fase 4 e o próximo restart tentam de novo), mas o token é reivindicado.
  slugs="$(curl -s --max-time 20 -H "x-internal-auth: $secret" \
    "http://127.0.0.1:${INTERNAL_API_PORT}/trpc/apps.list?input=%7B%22status%22%3A%22running%22%7D" \
    2>/dev/null | tr ',' '\n' | sed -n 's/.*"slug":"\([^"]*\)".*/\1/p')" || slugs=""
  if [ -z "$slugs" ]; then
    warn "could not list running apps from the core within 20s — nothing restored this boot"
    return 0
  fi

  for slug in $slugs; do
    # Já está no daemon: o boot normal, em que ninguém reiniciou nada.
    if pm2 describe "$slug" > /dev/null 2>&1; then continue; fi

    file="$ROOT/ecosystem/${slug}.config.js"
    if [ ! -f "$file" ]; then
      warn "app ${slug} is 'running' in the database but has no ecosystem file at ${file}"
      continue
    fi
    if pm2 start "$file" > /dev/null 2>&1; then
      log "  restored ${slug}"
      restored=$((restored + 1))
    else
      warn "could not restore ${slug} — check 'pm2 logs ${slug}'"
    fi
  done

  if [ "$restored" -gt 0 ]; then
    # O dump é o que o `pm2 resurrect` de um VPS lê. Mantê-lo em dia aqui custa
    # uma chamada e evita divergência entre os dois caminhos de entrega.
    pm2 save > /dev/null 2>&1 || warn 'pm2 save failed after restoring apps'
    log "restored ${restored} installed app(s) into the process manager"
  fi
}

# ---------------------------------------------------------------------------
# provisionamento headless (CAP-cloud-headless-first-run, IF-cloud-08)
# ---------------------------------------------------------------------------

wait_for_panel() {
  local i code
  for i in $(seq 1 90); do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 \
      "http://127.0.0.1:${PANEL_PORT}/" 2>/dev/null)" || code='000'
    if [ "$code" != '000' ]; then
      log "panel answered on 127.0.0.1:${PANEL_PORT} (HTTP ${code})"
      return 0
    fi
    sleep 2
  done
  return 1
}

# Quando o operador entrega a instância para um cliente, não há ninguém na
# frente da tela: o token de uso único faz a instalação nascer registrada e
# vinculada, e o cliente entra direto pelo /login.
#
# Uma falha aqui NÃO derruba o container, e essa é uma diferença deliberada em
# relação ao instalador. Lá, abortar devolve o erro a quem está no terminal.
# Aqui o token já pode ter sido consumido do outro lado, e matar o PID 1
# destruiria uma instância saudável sem devolver o token a ninguém. O que a
# falha faz é ficar visível onde quem provisiona olha: no log e na sonda, onde
# `aiosonPlayId` continua nulo — que é exatamente o que o provisionador do modo
# hospedagem confere antes de dar a instância por pronta.
claim_provisioning_token() {
  [ -n "${PLAY_PROVISION_TOKEN:-}" ] || return 0

  if [ -f "$PROVISION_MARKER" ]; then
    log 'provisioning token already used by an earlier boot — skipping'
    return 0
  fi

  local secret body_file out code body reason play_id
  secret="$(read_env_var INTERNAL_API_SECRET)"
  if [ -z "$secret" ]; then
    warn 'PLAY_PROVISION_TOKEN given but INTERNAL_API_SECRET is missing — not claiming'
    return 0
  fi

  # O token vai num arquivo, não na linha de comando: `ps` é legível por
  # qualquer processo do container.
  body_file="$(mktemp)"; out="$(mktemp)"
  chmod 0600 "$body_file"
  printf '{"token":"%s"}' "$PLAY_PROVISION_TOKEN" > "$body_file"

  code="$(curl -s -o "$out" -w '%{http_code}' --max-time 60 -X POST \
    "http://127.0.0.1:${PANEL_PORT}/api/provision" \
    -H 'content-type: application/json' \
    -H "x-internal-auth: $secret" \
    --data-binary "@$body_file" 2>/dev/null)" || code='000'
  rm -f "$body_file"

  body="$(cat "$out" 2>/dev/null || true)"
  rm -f "$out"
  reason="$(printf '%s' "$body"  | sed -n 's/.*"reason"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
  play_id="$(printf '%s' "$body" | sed -n 's/.*"aioson_play_id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"

  case "$code" in
    201)
      : > "$PROVISION_MARKER"
      log "install claimed for the customer — aioson.com id ${play_id:-<not returned>}"
      ;;
    409)
      # Já tem dono: o token não foi gasto e não há nada a reivindicar. Marcar
      # evita reintroduzir a tentativa a cada reinício.
      : > "$PROVISION_MARKER"
      warn 'this install already has an owner — the provisioning token was not used'
      ;;
    *)
      warn "provisioning failed (HTTP ${code}${reason:+, ${reason}}) — the customer has no access to this install yet"
      ;;
  esac
}

# ---------------------------------------------------------------------------
# pós-boot
# ---------------------------------------------------------------------------

# Tudo que precisa dos processos de pé. Roda em segundo plano porque o PID 1
# tem de ser o `pm2-runtime`: é ele que recebe o SIGTERM do `docker stop` e
# encerra os processos em ordem.
post_boot() {
  if caddy_admin_ready; then
    assert_caddy_state
    publish_base_routes
  else
    warn "the Caddy admin API never answered at ${CADDY_ADMIN} — no routes published"
  fi

  if wait_for_core; then
    restore_installed_apps
  else
    warn "the core never answered /health — installed apps were not restored"
  fi

  if [ -n "${PLAY_PROVISION_TOKEN:-}" ]; then
    if wait_for_panel; then
      claim_provisioning_token
    else
      warn "the panel never answered on 127.0.0.1:${PANEL_PORT} — provisioning token not used"
    fi
  fi

  log 'boot sequence complete'
}

# ---------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------

log "AIOSON Play Online ${PLAY_RELEASE_VERSION:-0.0.0-dev}"

[ -n "${DATABASE_URL:-}" ] || fail 'DATABASE_URL is required'
DATABASE_PROVIDER="${DATABASE_PROVIDER:-$(derive_database_provider "$DATABASE_URL")}"
case "$DATABASE_PROVIDER" in
  mysql) ;;
  # O cliente Prisma embarcado na imagem é gerado a partir de `schema.prisma`
  # (provider mysql) no build; a variante Postgres só existe em tempo de
  # migração, num diretório descartável. Um tenant Postgres migraria e depois
  # não conectaria. Recusar no boot, com a causa, é melhor do que um painel
  # que sobe e falha na primeira query. Suportar Postgres na imagem exige gerar
  # um cliente por provedor no build — pendência registrada para o dono.
  postgresql) fail "DATABASE_PROVIDER=postgresql is not supported by this image yet: the bundled Prisma client is generated for mysql (use MariaDB/MySQL, or install with scripts/install.sh --db postgres)" ;;
  # Os dois provedores que o Prisma deste projeto conhece (`cli/config.ts`).
  # Recusar aqui é melhor do que deixar a migração escolher um script vazio e
  # o painel subir contra um esquema que ninguém aplicou.
  *) fail "DATABASE_PROVIDER must be mysql or postgresql, got '$DATABASE_PROVIDER'" ;;
esac

log "  domain=${PLAY_DOMAIN:-<not set>}  provider=${DATABASE_PROVIDER}"
log "  channels=${PLAY_CHANNELS:-catalog,repository (default)}  edge-target=${PLAY_EDGE_TARGET:-<none, direct>}"
if [ -n "${PLAY_PROBE_TOKEN:-}" ]; then probe='enabled'; else probe='off'; fi
if [ -n "${PLAY_PROVISION_TOKEN:-}" ]; then claim='present'; else claim='none'; fi
log "  health probe=${probe}  provisioning token=${claim}"

write_env
wait_for_database
grant_database_admin
# A credencial de administrador morre aqui: nada abaixo — nem o `pm2-runtime`,
# nem os processos que ele sobe — a herda (banco-do-app, RULE-bda-04).
unset PLAY_DB_ADMIN_URL
run_migrations
write_caddy_config

# O ambiente do `.env` é o que painel, portal e core recebem: no VPS quem faz
# isso é o `EnvironmentFile` dos units; aqui é este laço — o `pm2-runtime` herda
# daqui e repassa aos processos. É o que mantém uma única fonte de verdade entre
# o arquivo que o operador inspeciona e o processo que roda, inclusive quando ele
# edita o arquivo dentro do container (as chaves do OAuth do GitHub, por
# exemplo) e reinicia.
#
# Um `source` seria mais curto e estaria errado: o shell expandiria `$`, crases e
# aspas do arquivo, e uma senha de banco com um cifrão viraria outra senha — ou
# um comando. `read` não expande nada.
export_env_file() {
  local key value
  while IFS='=' read -r key value; do
    # Comentário, linha vazia ou qualquer coisa que não seja um identificador de
    # ambiente. A guarda não é zelo: `export 'uma frase=x'` falha, e sob
    # `set -e` derrubaria o boot inteiro por causa de uma linha solta no .env.
    case "$key" in
      ''|[0-9]*|*[!A-Za-z0-9_]*) continue ;;
    esac
    # Paridade com o parser do core (`apps/core/src/cli/config.ts`), que aceita o
    # valor entre aspas.
    case "$value" in
      \"*\") value="${value#\"}"; value="${value%\"}" ;;
    esac
    export "$key=$value"
  done < "$ENV_FILE"
}
export_env_file

post_boot &

log 'starting the process manager'
exec pm2-runtime start "$ROOT/ecosystem.config.cjs"
