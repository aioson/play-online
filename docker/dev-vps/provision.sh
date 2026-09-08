#!/usr/bin/env bash
# Provisiona o VPS simulado rodando o scripts/install.sh de produção.
#
# Roda DENTRO do container (`docker compose exec vps vps-provision`). Tudo que
# faz antes de chamar o install.sh é preparar o que um VPS de verdade já teria
# e um container não tem: acesso ao socket do Docker e a rede interna.
#
# O install.sh em si roda sem patch nenhum — é o mesmo caminho que um cliente
# executa via `curl … | sudo bash`. É esse o ponto do exercício.

set -euo pipefail

log()  { printf '\033[1;36m[vps]\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[vps]\033[0m WARN: %s\n' "$*" >&2; }
fail() { printf '\033[1;31m[vps]\033[0m ERRO: %s\n' "$*" >&2; exit 1; }

REPO_MOUNT="${REPO_MOUNT:-/mnt/repo}"
SRC="${SRC:-/opt/aioson/play-online-src}"
ROOT="${ROOT:-/opt/aioson/play-online}"
AUTH_SRC="${AUTH_SRC:-/opt/aioson/auth-service}"
USER_NAME="${USER_NAME:-aioson}"
DB="${VPS_DB:-mariadb}"
DOMAIN="${PLAY_DOMAIN:-127-0-0-1.sslip.io}"
NETWORK="${DOCKER_NETWORK:-aioson-play-online}"
RELEASE="${RELEASE:-}"

# ---------- 1. systemd pronto ----------
log 'aguardando systemd'
for _ in $(seq 1 30); do
  state="$(systemctl is-system-running 2>/dev/null || true)"
  case "$state" in
    running|degraded) break ;;
  esac
  sleep 1
done
[[ -n "${state:-}" ]] || fail 'systemd não subiu — confira privileged/cgroup no docker-compose.yml'
log "systemd: $state"

# ---------- 2. socket do Docker ----------
# Num VPS real o daemon é local e o instalador põe o usuário no grupo `docker`.
# Aqui o socket vem do host e chega com o GID do host, que raramente coincide
# com um grupo existente na imagem. Criamos um grupo com aquele GID exato.
[[ -S /var/run/docker.sock ]] || fail 'socket do Docker ausente — falta o volume /var/run/docker.sock no compose'

sock_gid="$(stat -c '%g' /var/run/docker.sock)"
if getent group "$sock_gid" >/dev/null; then
  sock_group="$(getent group "$sock_gid" | cut -d: -f1)"
else
  sock_group='dockerhost'
  groupadd -g "$sock_gid" "$sock_group"
fi
log "socket do Docker: grupo $sock_group (gid $sock_gid)"

docker version --format '{{.Server.Version}}' >/dev/null 2>&1 \
  || fail 'o daemon do host não respondeu pelo socket montado'
log "daemon do host: $(docker version --format '{{.Server.Version}}')"

# ---------- 3. aioson-auth ----------
# O install.sh clona o serviço de auth de um repositório separado que este
# ambiente não alcança. Sem isto o `git clone` aborta o instalador inteiro
# (set -e).
#
# Com o tree montado em /upstream/aioson-auth (ver docker-compose.yml), semeamos
# o serviço DE VERDADE: `npm ci` refaz os binários nativos no Linux e o
# install.sh liga o Prisma no MariaDB. Sem o tree, cai no stub, que responde
# /health e nada mais — não emite nem valida token nenhum.
AUTH_UPSTREAM="${AUTH_UPSTREAM:-/upstream/aioson-auth}"

if [[ ! -d "$AUTH_SRC/.git" && -f "$AUTH_UPSTREAM/package.json" ]]; then
  log "semeando o aioson-auth real a partir de $AUTH_UPSTREAM"
  # O install.sh cria este usuário mais adiante, mas o `npm ci` do auth roda
  # como ele — o diretório precisa nascer com o dono certo. Mesma linha do
  # `ensure_user` do instalador, para não divergir.
  id -u "$USER_NAME" >/dev/null 2>&1 \
    || useradd --system --create-home --shell /bin/bash --home-dir "$ROOT" "$USER_NAME"
  mkdir -p "$AUTH_SRC"
  # node_modules e .git ficam de fora: os binários nativos são do Windows e o
  # histórico não interessa. `dist/` entra — é JS puro e serve de rede de
  # segurança caso o build dentro do container falhe.
  rsync -a --delete \
    --exclude '.git' \
    --exclude 'node_modules' \
    --exclude '.env' \
    --exclude '*.db' \
    "$AUTH_UPSTREAM/" "$AUTH_SRC/"
  # `clone_or_update_auth` só checa a existência de .git; sem remote, o
  # `git pull` dele falha em silêncio, que é o comportamento desejado.
  git -C "$AUTH_SRC" init --quiet
  chown -R "$USER_NAME:$USER_NAME" "$AUTH_SRC"
  log 'aioson-auth real semeado'
fi

if [[ ! -d "$AUTH_SRC/.git" ]]; then
  log 'semeando stub do aioson-auth (repo real indisponível neste ambiente)'
  mkdir -p "$AUTH_SRC/dist/server"
  cat > "$AUTH_SRC/dist/server/server.js" <<'STUB'
// STUB de desenvolvimento — não é o aioson-auth de verdade.
// Existe só para o install.sh completar sua fase de auth num ambiente que não
// tem acesso ao repositório aioson-auth. Não emite nem valida tokens.
const http = require('node:http');
const port = Number(process.env.PORT || 3001);
http
  .createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, stub: true }));
      return;
    }
    res.writeHead(501, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'aioson-auth stub — sem implementação real' }));
  })
  .listen(port, '127.0.0.1', () => console.log(`[auth-stub] :${port}`));
STUB
  printf '{"name":"aioson-auth-stub","private":true,"version":"0.0.0"}\n' \
    > "$AUTH_SRC/package.json"
  git -C "$AUTH_SRC" init --quiet
  git -C "$AUTH_SRC" add -A
  git -C "$AUTH_SRC" -c user.email=vps@local -c user.name=vps \
    commit --quiet -m 'auth stub'
fi

# ---------- 4. rede interna do PaaS ----------
# ManagedDatabaseProvisioner roda `docker run --network aioson-play-online`.
# O compose já cria essa rede; garantimos aqui para o caso de `docker compose
# up vps` isolado.
if ! docker network inspect "$NETWORK" >/dev/null 2>&1; then
  log "criando rede $NETWORK"
  docker network create "$NETWORK" >/dev/null
fi
log "rede $NETWORK ok"

# ---------- 5. ref a instalar ----------
if [[ -z "$RELEASE" ]]; then
  RELEASE="$(git -C "$REPO_MOUNT" rev-parse --abbrev-ref HEAD 2>/dev/null || echo main)"
fi
log "instalando ref '$RELEASE' a partir de $REPO_MOUNT"

# ---------- 6. install.sh, sem modificações ----------
# As quatro configurações de nuvem (IF-cloud-07) chegam pelo ambiente e viram
# flags só quando definidas — ausentes, o instalador roda exatamente como antes.
# Elas não estão no `environment:` do compose de propósito: são de execução, não
# do serviço. O caminho é
#
#   docker compose exec -e PLAY_PROVISION_TOKEN=<token> \
#                       -e PLAY_CHANNELS=catalog \
#                       -e PLAY_EDGE_TARGET=edge.exemplo.test \
#                       -e PLAY_PROBE_TOKEN=<32+ chars> \
#                       vps vps-provision
#
# `PLAY_PROVISION_TOKEN` não vira flag: o install.sh já o lê do ambiente, e
# assim o token de uso único não aparece na linha de comando de ninguém.
INSTALL_FLAGS=()
if [[ -n "${PLAY_CHANNELS:-}" ]]; then
  INSTALL_FLAGS+=(--channels "$PLAY_CHANNELS")
  log "canais: $PLAY_CHANNELS"
fi
if [[ -n "${PLAY_EDGE_TARGET:-}" ]]; then
  INSTALL_FLAGS+=(--edge-target "$PLAY_EDGE_TARGET")
  log "destino de borda: $PLAY_EDGE_TARGET"
fi
if [[ -n "${PLAY_PROBE_TOKEN:-}" ]]; then
  INSTALL_FLAGS+=(--probe-token "$PLAY_PROBE_TOKEN")
  log 'sonda de saúde autenticada: ligada'
fi
if [[ -n "${PLAY_PROVISION_TOKEN:-}" ]]; then
  export PLAY_PROVISION_TOKEN
  log 'token de provisionamento presente — primeiro acesso headless'
fi

bash "$REPO_MOUNT/scripts/install.sh" \
  --repo "$REPO_MOUNT" \
  --release "$RELEASE" \
  --src "$SRC" \
  --root "$ROOT" \
  --db "$DB" \
  --user "$USER_NAME" \
  --domain "$DOMAIN" \
  --caddy-binary /usr/local/share/aioson/caddy \
  ${INSTALL_FLAGS[@]+"${INSTALL_FLAGS[@]}"}

# ---------- 7. SMTP de teste ----------
# O `write_auth_env` do instalador não escreve SMTP nenhum, e está certo: num
# VPS real quem configura o transporte é o dono, pelo gerenciador. A simulação
# precisa dele já ligado para que "esqueci a senha" e a confirmação de e-mail
# entreguem em algum lugar visível — o serviço `mailpit` do compose, cuja caixa
# de entrada fica em http://127.0.0.1:8025 (AC-ase-23).
#
# O `mailer.ts` do Auth lê a configuração do gerenciador primeiro e só cai
# nestas variáveis quando não há nada gravado (ADR-ase-05): o que o dono
# configurar na tela continua vencendo, aqui como em produção.
SMTP_RELAY_HOST="${SMTP_RELAY_HOST:-mailpit}"
SMTP_RELAY_PORT="${SMTP_RELAY_PORT:-1025}"
SMTP_SENDER="${SMTP_SENDER:-nao-responda@simulacao.aioson.test}"

if [[ ! -f "$AUTH_SRC/.env" ]]; then
  warn "sem $AUTH_SRC/.env — o instalador não gerou o ambiente do Auth; sem transporte de e-mail"
elif grep -q '^SMTP_HOST=' "$AUTH_SRC/.env"; then
  log 'transporte de e-mail já configurado no .env do aioson-auth'
else
  log "apontando o aioson-auth para ${SMTP_RELAY_HOST}:${SMTP_RELAY_PORT}"
  # Append preserva dono e modo 0600 que o instalador deu ao arquivo.
  {
    printf 'SMTP_HOST=%s\n' "$SMTP_RELAY_HOST"
    printf 'SMTP_PORT=%s\n' "$SMTP_RELAY_PORT"
    printf 'SMTP_FROM_EMAIL=%s\n' "$SMTP_SENDER"
  } >> "$AUTH_SRC/.env"
  # systemd só lê o EnvironmentFile ao iniciar: sem o restart o processo que
  # já está de pé continua sem transporte nenhum.
  systemctl restart aioson-auth.service
  log 'aioson-auth reiniciado com o transporte de e-mail'
fi

# ---------- 7b. identidade do dono: o Auth valida o Bearer no aioson.com ----------
# O handoff e a criação de vínculos chegam ao Auth com o Bearer do dono, e o
# Auth confirma quem ele é em `AIOSON_COM_BASE_URL` (`/api/app-auth/me` e a
# posse da instalação). Aqui quem responde por isso é o marketplace simulado,
# o mesmo que o painel já usa como Catálogo.
if [[ -f "$AUTH_SRC/.env" ]] && ! grep -q '^AIOSON_COM_BASE_URL=' "$AUTH_SRC/.env"; then
  printf 'AIOSON_COM_BASE_URL=%s\n' "${AIOSON_COM_URL:-http://marketplace:8080}" >> "$AUTH_SRC/.env"
  systemctl restart aioson-auth.service
  log 'aioson-auth apontado para o aioson.com simulado'
fi

# ---------- 8. pós-install: acesso do serviço ao Docker ----------
# Só agora o usuário existe (o install.sh o cria). A API roda como ele e
# precisa do socket para a camada PaaS funcionar.
usermod -aG "$sock_group" "$USER_NAME"
log "usuário $USER_NAME adicionado ao grupo $sock_group"

# systemd só entrega os grupos suplementares novos num restart do serviço.
systemctl restart aioson-play-online.service
log 'API reiniciada com acesso ao Docker'

cat <<EOF

  VPS provisionado.

    portal   http://${DOMAIN}
    painel   http://play.${DOMAIN}
    apps     http://<slug>.${DOMAIN}
    e-mail   http://127.0.0.1:8025  (caixa do mailpit: reset e confirmação)

  Auth:    $( [[ -f "$AUTH_SRC/src/app.ts" ]] && echo "aioson-auth real, semeado de $AUTH_UPSTREAM" || echo 'modo stub — ver "Limitações" no README' )
  Nuvem:   canais=${PLAY_CHANNELS:-catalog,repository (default)}  borda=${PLAY_EDGE_TARGET:-<nenhuma, IP público>}
           sonda=$( [[ -n "${PLAY_PROBE_TOKEN:-}" ]] && echo 'ligada em /api/health' || echo 'desligada (401)' )
           primeiro acesso=$( [[ -n "${PLAY_PROVISION_TOKEN:-}" ]] && echo 'headless, já reivindicado pelo token' || echo 'pelo navegador, como sempre' )

  Estado:   docker compose exec vps systemctl status aioson-play-online
  Logs:     docker compose exec vps journalctl -u aioson-play-online -f
  CLI:      docker compose exec vps sudo -u ${USER_NAME} \\
              node ${SRC}/apps/core/dist/cli/index.js list

EOF
